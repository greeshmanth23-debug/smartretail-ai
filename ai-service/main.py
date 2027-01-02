import base64
from datetime import datetime, timedelta, timezone
import os
import re
import time
from typing import Literal
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel
from dotenv import load_dotenv
from google import genai
from google.genai import types
from db import get_db
from tools import build_shop_tools

load_dotenv()

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
if not GEMINI_API_KEY:
    raise RuntimeError("GEMINI_API_KEY is not set in ai-service/.env")

GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
VOICE_GEMINI_MODEL = os.getenv("VOICE_GEMINI_MODEL", GEMINI_MODEL)
INTERNAL_API_SECRET = os.getenv("INTERNAL_API_SECRET", "")

client = genai.Client(api_key=GEMINI_API_KEY)
app = FastAPI(title="SmartRetail AI - Genie Service")


class ChatMessage(BaseModel):
    role: Literal["user", "model"]
    text: str


class ChatRequest(BaseModel):
    userid: str
    message: str
    history: list[ChatMessage] = []


class ChatResponse(BaseModel):
    reply: str


class VoiceBillRequest(BaseModel):
    userid: str
    audio_base64: str
    mime_type: str = "audio/webm"


class VoiceBillItem(BaseModel):
    productid: str
    productname: str
    quantity: int


class VoiceBillResponse(BaseModel):
    transcript: str
    customer_id: str | None = None
    items: list[VoiceBillItem] = []
    unmatched: list[str] = []
    should_finalize: bool = False


class VoiceLearnMapping(BaseModel):
    phrase: str
    productid: str


class VoiceLearnRequest(BaseModel):
    userid: str
    mappings: list[VoiceLearnMapping] = []


class InsightSuggestion(BaseModel):
    title: str
    category: str
    product_focus: str | None = None
    advice: str


class AlertNotification(BaseModel):
    type: str
    severity: str
    title: str
    message: str


class AIGeneratedInsights(BaseModel):
    dashboard_hints: list[str] = []
    sales_suggestions: list[InsightSuggestion] = []


class InsightsRequest(BaseModel):
    userid: str
    force_refresh: bool = False


class GenieInsightsResponse(BaseModel):
    generated_at: str
    notifications: list[AlertNotification] = []
    dashboard_hints: list[str] = []
    sales_suggestions: list[InsightSuggestion] = []


_insights_cache: dict[str, dict] = {}


SYSTEM_INSTRUCTION = (
    "You are Genie, the AI retail assistant for SmartRetail AI shopkeepers. "
    "Always use the provided tools to fetch real data from this shopkeeper's store "
    "(inventory, stock, expiry dates, sales, bills, profit, and customers) before answering "
    "any question about their business. Never invent or guess product names, counts, dates, "
    "or currency amounts. If a tool returns empty results, say so clearly. "
    "Format currency in ₹ (INR), keep replies concise and practical, and reply in the "
    "same language as the shopkeeper (English or Telugu)."
)


NUMBER_AND_TRIGGER_WORDS = {
    "0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15", "20",
    "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
    "eleven", "twelve", "thirteen", "fourteen", "fifteen", "twenty", "thirty", "forty", "fifty",
    "hundred", "dozen", "half", "okati", "oka", "rendu", "moodu", "naalugu", "nalugu", "aidu",
    "aaru", "edu", "yedu", "enimidi", "tommidi", "padi", "padhi", "padakondu", "padakundu",
    "pannendu", "panrendu", "padamoodu", "padhnaalugu", "padanalugu", "padihenu", "padahaaru",
    "padihedu", "paddhenimidi", "pandommidi", "iravai", "muppai", "nalabhai", "yaabhai",
    "aravai", "debbai", "enabhai", "tombhai", "vanda", "nooru", "chalu", "chaalu", "done", "bill",
    "చాలు", "ఒకటి", "రెండు", "మూడు", "నాలుగు", "ఐదు", "ఆరు", "ఏడు", "ఎనిమిది", "తొమ్మిది", "పది",
    "పదకొండు", "పన్నెండు", "ఇరవై",
}


def _normalize_phrase(text: str) -> str:
    return " ".join(text.strip().lower().split())


def _clean_product_phrase(text: str) -> str:
    words = [w for w in _normalize_phrase(text).split() if not w.isdigit() and w not in NUMBER_AND_TRIGGER_WORDS]
    return " ".join(words)


def _contains_number_word(text: str) -> bool:
    tokens = _normalize_phrase(text).split()
    return any(t.isdigit() or t in NUMBER_AND_TRIGGER_WORDS for t in tokens)


def _get_top_daily_products(db, userid: str, limit: int = 15) -> list[dict]:
    counts: dict[str, int] = {}
    names: dict[str, str] = {}
    for bill in db["bills"].find({"userid": userid}, {"cart": 1}):
        for item in bill.get("cart") or []:
            pid = item.get("productid")
            if not pid:
                continue
            counts[pid] = counts.get(pid, 0) + int(item.get("count") or 1)
            if item.get("productname"):
                names[pid] = item["productname"]
    ranked = sorted(counts.items(), key=lambda x: x[1], reverse=True)[:limit]
    return [{"productid": pid, "productname": names.get(pid, ""), "sold_count": qty} for pid, qty in ranked]


def _save_voice_mappings(db, userid: str, mappings: list[tuple[str, dict]]) -> int:
    saved = 0
    now = datetime.now(timezone.utc)
    for raw_phrase, product in mappings:
        phrase = _clean_product_phrase(raw_phrase)
        if not phrase or len(phrase) < 2:
            continue
        db["voice_memories"].update_one(
            {"userid": userid, "phrase": phrase},
            {
                "$set": {
                    "productid": product["productid"],
                    "productname": product["productname"],
                    "updatedAt": now,
                },
                "$inc": {"hits": 1},
                "$setOnInsert": {"createdAt": now},
            },
            upsert=True,
        )
        saved += 1
    return saved


@app.get("/health")
def health_check():
    return {"status": "ok", "service": "genie-ai"}


@app.post("/chat", response_model=ChatResponse)
def chat_with_genie(
    req: ChatRequest,
    x_internal_key: str | None = Header(default=None),
):
    if INTERNAL_API_SECRET and x_internal_key != INTERNAL_API_SECRET:
        raise HTTPException(status_code=403, detail="Forbidden: invalid internal key")

    if not req.userid.strip():
        raise HTTPException(status_code=400, detail="userid is required")
    if not req.message.strip():
        raise HTTPException(status_code=400, detail="Message cannot be empty")

    shop_user = get_db()["users"].find_one({"userid": req.userid}, {"_id": 1, "role": 1})
    if not shop_user:
        raise HTTPException(status_code=404, detail="Shop user not found")

    try:
        shop_tools = build_shop_tools(req.userid)
        contents = [
            types.Content(
                role=item.role,
                parts=[types.Part.from_text(text=item.text)],
            )
            for item in req.history[-12:]
            if item.text.strip()
        ]
        contents.append(
            types.Content(
                role="user",
                parts=[types.Part.from_text(text=req.message.strip())],
            )
        )

        response = client.models.generate_content(
            model=GEMINI_MODEL,
            contents=contents,
            config=types.GenerateContentConfig(
                system_instruction=SYSTEM_INSTRUCTION,
                tools=shop_tools,
            ),
        )
        return ChatResponse(reply=response.text or "Sorry, I could not generate a reply.")
    except Exception as err:
        raise HTTPException(status_code=500, detail=f"LLM error: {err}")


@app.post("/voice-bill", response_model=VoiceBillResponse)
def parse_voice_bill(
    req: VoiceBillRequest,
    x_internal_key: str | None = Header(default=None),
):
    if INTERNAL_API_SECRET and x_internal_key != INTERNAL_API_SECRET:
        raise HTTPException(status_code=403, detail="Forbidden: invalid internal key")

    if not req.userid.strip():
        raise HTTPException(status_code=400, detail="userid is required")
    if not req.audio_base64.strip():
        raise HTTPException(status_code=400, detail="Audio data is required")

    try:
        audio_bytes = base64.b64decode(req.audio_base64)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid base64 audio data")

    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Audio clip is empty")

    db = get_db()
    shop_user = db["users"].find_one({"userid": req.userid}, {"_id": 1, "shopname": 1})
    if not shop_user:
        raise HTTPException(status_code=404, detail="Shop user not found")

    products = list(db["products"].find({"userid": req.userid}))
    if not products:
        raise HTTPException(status_code=400, detail="No products found in your inventory")

    customers = list(db["customers"].find({"userid": req.userid}))

    product_catalog = [
        {
            "productid": p.get("productid"),
            "productname": p.get("productname"),
            "price": p.get("price"),
            "stock": p.get("quantity"),
        }
        for p in products
        if p.get("productid") and p.get("productname")
    ]
    customer_catalog = [
        {
            "customerid": c.get("customerid"),
            "customername": c.get("customername"),
        }
        for c in customers
        if c.get("customerid") and c.get("customername")
    ]

    top_daily = _get_top_daily_products(db, req.userid)
    raw_memories = list(
        db["voice_memories"].find({"userid": req.userid}).sort("hits", -1).limit(50)
    )
    # Ignore any legacy aliases that accidentally included number words like 'rendu'
    learned_memories = [
        m for m in raw_memories
        if m.get("phrase") and not _contains_number_word(m["phrase"])
    ][:30]

    products_by_id = {p["productid"]: p for p in product_catalog}
    products_by_name = {p["productname"].strip().lower(): p for p in product_catalog}
    alias_to_product = {}
    for mem in learned_memories:
        pid = mem.get("productid")
        if pid in products_by_id:
            alias_to_product[_normalize_phrase(mem["phrase"])] = products_by_id[pid]

    clean_mime = req.mime_type.split(";")[0].strip() or "audio/webm"
    shop_name = shop_user.get("shopname") or "Retail Store"
    top_daily_lines = (
        "\n".join(
            f"- {d['productname']} (billed {d['sold_count']} units recently)"
            for d in top_daily
            if d.get("productname")
        )
        or "- (no billing history yet)"
    )
    alias_lines = (
        "\n".join(
            f"- \"{m['phrase']}\" -> {m['productname']} (id={m['productid']}, used {m.get('hits', 1)}x)"
            for m in learned_memories
            if m.get("productid") in products_by_id
        )
        or "- (none learned yet)"
    )
    catalog_lines = "\n".join(
        f"- id={p['productid']} | name={p['productname']} | price={p['price']} | stock={p['stock']}"
        for p in product_catalog
    )
    customer_lines = (
        "\n".join(
            f"- id={c['customerid']} | name={c['customername']}"
            for c in customer_catalog
        )
        or "- (none)"
    )

    prompt = (
        f"You are transcribing a noisy retail store voice order for \"{shop_name}\". "
        "Focus ONLY on the primary speaker closest to the microphone and ignore background shop chatter, "
        "vehicles, or fan noise. The speaker may use English, Telugu (script or Romanized), or a mix of both.\n\n"
        "Telugu / Indian English number dictionary (convert accurately to integers, including 10+):\n"
        "- 1: okati / oka / ఒకటి / one\n"
        "- 2: rendu / రెండు / two / to / too\n"
        "- 3: moodu / మూడు / three\n"
        "- 4: naalugu / nalugu / నాలుగు / four\n"
        "- 5: aidu / ఐదు / five\n"
        "- 6: aaru / ఆరు / six\n"
        "- 7: edu / yedu / ఏడు / seven\n"
        "- 8: enimidi / ఎనిమిది / eight\n"
        "- 9: tommidi / తొమ్మిది / nine\n"
        "- 10: padi / padhi / పది / ten\n"
        "- 11: padakondu / padakundu / పదకొండు / eleven\n"
        "- 12: pannendu / panrendu / పన్నెండు / twelve / dozen\n"
        "- 13: padamoodu / పదమూడు / thirteen\n"
        "- 14: padhnaalugu / padanalugu / పద్నాలుగు / fourteen\n"
        "- 15: padihenu / పదిహేను / fifteen\n"
        "- 16: padahaaru / పదహారు / sixteen\n"
        "- 17: padihedu / పదిహేడు / seventeen\n"
        "- 18: paddhenimidi / పద్దెనిమిది / eighteen\n"
        "- 19: pandommidi / పందొమ్మిది / nineteen\n"
        "- 20: iravai / ఇరవై / twenty (e.g. iravai okati=21, iravai aidu=25)\n"
        "- 30: muppai / ముప్పై, 40: nalabhai / నలభై, 50: yaabhai / యాభై, 60: aravai, 70: debbai, 80: enabhai, 90: tombhai, 100: vanda / nooru\n\n"
        f"Most Frequently Billed Daily Items in \"{shop_name}\" (prefer these when noisy speech sounds close):\n"
        f"{top_daily_lines}\n\n"
        f"Learned Product Name Aliases Specific to \"{shop_name}\":\n"
        f"{alias_lines}\n\n"
        "Full Store Product Catalog (match singular/plural, phonetic spellings in noise, and Telugu names):\n"
        f"{catalog_lines}\n\n"
        "Registered Customers:\n"
        f"{customer_lines}\n\n"
        "Instructions:\n"
        "1. First listen carefully and write the COMPLETE verbatim words heard in `transcript` (including trailing finish words like 'done', 'chalu', 'chaalu', 'bill', or 'చాలు').\n"
        "2. Extract EVERY separate item mentioned in the order (do not merge or drop items when multiple products are spoken).\n"
        "3. Pay extra attention to the EXACT quantity spoken for each item — listen carefully to distinguish 5 vs 8, 10 (padi/padhi) vs 11 (padakondu/padakundu) vs 12 (pannendu), etc. NEVER assume or repeat quantity 2 unless 'two'/'rendu'/'2' was clearly spoken for that item.\n"
        "4. Put `customer_id` ONLY if a registered customer name was clearly spoken, otherwise null.\n"
        "5. If the speaker says 'chalu', 'chaalu', 'చాలు', 'done', or 'bill' to finish the order, set `should_finalize` to true and do NOT put those words in `unmatched`.\n"
        "6. Put any spoken item NOT in the catalog (excluding finish words) into `unmatched`."
    )

    try:
        response = client.models.generate_content(
            model=VOICE_GEMINI_MODEL,
            contents=[
                types.Part.from_bytes(data=audio_bytes, mime_type=clean_mime),
                prompt,
            ],
            config=types.GenerateContentConfig(
                temperature=0.0,
                response_mime_type="application/json",
                response_schema=VoiceBillResponse,
            ),
        )
        if response.parsed:
            parsed = response.parsed
        elif response.text:
            parsed = VoiceBillResponse.model_validate_json(response.text)
        else:
            raise ValueError("Empty voice response from model")
        print(
            f"[VOICE BILL] shop={shop_name!r} bytes={len(audio_bytes)} mime={clean_mime} "
            f"transcript={parsed.transcript!r} items={parsed.items} unmatched={parsed.unmatched}"
        )

        valid_customer_ids = {c["customerid"] for c in customer_catalog}

        def find_catalog_product(spoken_id: str, spoken_name: str):
            if spoken_id in products_by_id:
                return products_by_id[spoken_id]
            key = _normalize_phrase(spoken_name)
            if key in alias_to_product:
                return alias_to_product[key]
            if key in products_by_name:
                return products_by_name[key]
            singular = key[:-1] if key.endswith("s") else key
            if singular in products_by_name:
                return products_by_name[singular]
            if f"{key}s" in products_by_name:
                return products_by_name[f"{key}s"]
            return None

        verified_items = []
        remaining_unmatched = []

        for item in parsed.items:
            matched = find_catalog_product(item.productid, item.productname)
            if not matched:
                remaining_unmatched.append(item.productname)
                continue
            qty = max(1, int(item.quantity or 1))
            verified_items.append(
                VoiceBillItem(
                    productid=matched["productid"],
                    productname=matched["productname"],
                    quantity=qty,
                )
            )

        trigger_words = {"chalu", "chaalu", "done", "bill", "చాలు"}
        has_trigger_in_transcript = bool(
            re.search(r"\b(chalu|chaalu|done|bill)\b", parsed.transcript, re.IGNORECASE)
            or "చాలు" in parsed.transcript
        )

        # Also check if any 'unmatched' phrase was actually taught in this shop's voice_memories
        for raw_phrase in parsed.unmatched:
            norm = _normalize_phrase(raw_phrase)
            if norm in trigger_words:
                continue
            if norm in alias_to_product:
                matched = alias_to_product[norm]
                verified_items.append(
                    VoiceBillItem(
                        productid=matched["productid"],
                        productname=matched["productname"],
                        quantity=1,
                    )
                )
            else:
                remaining_unmatched.append(raw_phrase)

        verified_customer_id = (
            parsed.customer_id if parsed.customer_id in valid_customer_ids else None
        )

        return VoiceBillResponse(
            transcript=parsed.transcript,
            customer_id=verified_customer_id,
            items=verified_items,
            unmatched=remaining_unmatched,
            should_finalize=bool(parsed.should_finalize or has_trigger_in_transcript),
        )
    except HTTPException:
        raise
    except Exception as err:
        raise HTTPException(status_code=500, detail=f"Voice billing error: {err}")


@app.post("/voice-learn")
def learn_voice_mappings(
    req: VoiceLearnRequest,
    x_internal_key: str | None = Header(default=None),
):
    if INTERNAL_API_SECRET and x_internal_key != INTERNAL_API_SECRET:
        raise HTTPException(status_code=403, detail="Forbidden: invalid internal key")

    if not req.userid.strip():
        raise HTTPException(status_code=400, detail="userid is required")

    db = get_db()
    products = list(db["products"].find({"userid": req.userid}))
    products_by_id = {
        p.get("productid"): p
        for p in products
        if p.get("productid") and p.get("productname")
    }

    valid_pairs = []
    for m in req.mappings:
        product = products_by_id.get(m.productid)
        if product and m.phrase.strip():
            valid_pairs.append((m.phrase, product))

    saved_count = _save_voice_mappings(db, req.userid, valid_pairs)
    return {"message": "Learned voice mappings saved", "saved": saved_count}


def _to_naive_utc(dt):
    if not isinstance(dt, datetime):
        return None
    if dt.tzinfo is not None:
        return dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt


def _get_doc_dt(doc):
    created = _to_naive_utc(doc.get("createdAt"))
    if created:
        return created
    oid = doc.get("_id")
    if hasattr(oid, "generation_time"):
        return _to_naive_utc(oid.generation_time)
    return None


@app.post("/insights", response_model=GenieInsightsResponse)
def get_realtime_insights(
    req: InsightsRequest,
    x_internal_key: str | None = Header(default=None),
):
    if INTERNAL_API_SECRET and x_internal_key != INTERNAL_API_SECRET:
        raise HTTPException(status_code=403, detail="Forbidden: invalid internal key")

    if not req.userid.strip():
        raise HTTPException(status_code=400, detail="userid is required")

    db = get_db()
    shop_user = db["users"].find_one({"userid": req.userid}, {"_id": 1, "shopname": 1, "username": 1})
    if not shop_user:
        raise HTTPException(status_code=404, detail="Shop user not found")

    now_utc = datetime.now(timezone.utc).replace(tzinfo=None)
    today_local = datetime.now().strftime("%Y-%m-%d")
    soon_cutoff = now_utc + timedelta(days=7)

    products = list(db["products"].find({"userid": req.userid}))
    bills = list(db["bills"].find({"userid": req.userid}))
    customers = list(db["customers"].find({"userid": req.userid}))

    # 1. Deterministic real-time notifications (expiry & stock alerts)
    notifications: list[AlertNotification] = []
    total_qty = 0
    product_stats = {}

    for p in products:
        pid = p.get("productid")
        pname = p.get("productname") or "Item"
        qty = int(p.get("quantity") or 0)
        price = float(p.get("price") or 0)
        cost = float(p.get("purchase_cost") or 0)
        total_qty += qty

        if pid:
            product_stats[pid] = {
                "name": pname,
                "category": p.get("category") or "other",
                "stock": qty,
                "price": price,
                "purchase_cost": cost,
                "margin": round(price - cost, 2),
                "expiry": _to_naive_utc(p.get("expirydate")),
                "units_sold": 0,
                "revenue": 0.0,
            }

        exp = _to_naive_utc(p.get("expirydate"))
        if exp:
            exp_str = exp.strftime("%Y-%m-%d")
            if exp < now_utc:
                notifications.append(
                    AlertNotification(
                        type="expired",
                        severity="critical",
                        title=f"{pname} Expired",
                        message=f"Expired on {exp_str} with {qty} unit(s) still in stock.",
                    )
                )
            elif exp <= soon_cutoff:
                days_left = max(0, (exp.date() - now_utc.date()).days)
                notifications.append(
                    AlertNotification(
                        type="expiring_soon",
                        severity="warning",
                        title=f"{pname} Expiring Soon",
                        message=f"Expires on {exp_str} ({days_left} day(s) left, {qty} in stock).",
                    )
                )

        if qty <= 0:
            notifications.append(
                AlertNotification(
                    type="out_of_stock",
                    severity="critical",
                    title=f"{pname} Out of Stock",
                    message="0 units remaining — reorder immediately so billing doesn't pause.",
                )
            )
        elif qty <= 5:
            notifications.append(
                AlertNotification(
                    type="low_stock",
                    severity="warning",
                    title=f"Low Stock: {pname}",
                    message=f"Only {qty} unit(s) remaining — consider reordering soon.",
                )
            )

    # 2. Compute real-time sales patterns (by product, day-of-week, and hour)
    total_revenue = 0.0
    weekday_sales: dict[str, float] = {}
    hour_sales: dict[int, float] = {}

    for bill in bills:
        bill_total = float(bill.get("total") or 0)
        total_revenue += bill_total

        bill_dt = bill.get("createdAt") or _get_doc_dt(bill)
        if isinstance(bill_dt, datetime):
            local_dt = bill_dt.astimezone() if bill_dt.tzinfo else bill_dt
            day_name = local_dt.strftime("%A")
            weekday_sales[day_name] = weekday_sales.get(day_name, 0.0) + bill_total
            hour_sales[local_dt.hour] = hour_sales.get(local_dt.hour, 0.0) + bill_total

        for item in bill.get("cart") or []:
            pid = item.get("productid")
            count = int(item.get("count") or 0)
            unit_price = float(item.get("productprice") or item.get("price") or 0)
            if pid in product_stats:
                product_stats[pid]["units_sold"] += count
                product_stats[pid]["revenue"] += unit_price * count

    fingerprint = f"{len(products)}:{total_qty}:{len(bills)}:{round(total_revenue, 2)}:{len(customers)}:{today_local}"
    cached = _insights_cache.get(req.userid)
    now_epoch = time.time()

    if (
        not req.force_refresh
        and cached
        and cached.get("fingerprint") == fingerprint
        and (now_epoch - cached.get("ts", 0)) < 180
    ):
        return GenieInsightsResponse(
            generated_at=cached["generated_at"],
            notifications=notifications,
            dashboard_hints=cached["dashboard_hints"],
            sales_suggestions=cached["sales_suggestions"],
        )

    shop_name = shop_user.get("shopname") or "Retail Store"
    peak_day = max(weekday_sales.items(), key=lambda x: x[1])[0] if weekday_sales else "No data yet"
    peak_hour = (
        f"{max(hour_sales.items(), key=lambda x: x[1])[0]:02d}:00"
        if hour_sales
        else "No data yet"
    )
    product_summary_lines = (
        "\n".join(
            f"- {s['name']} ({s['category']}): stock={s['stock']}, price=₹{s['price']}, "
            f"cost=₹{s['purchase_cost']}, profit_per_unit=₹{s['margin']}, "
            f"units_sold={s['units_sold']}, revenue=₹{round(s['revenue'], 2)}, "
            f"expiry={s['expiry'].strftime('%Y-%m-%d') if s['expiry'] else 'none'}"
            for s in product_stats.values()
        )
        or "- No products added yet"
    )
    alert_summary = "\n".join(f"- [{n.severity}] {n.title}: {n.message}" for n in notifications) or "- All stock & expiry healthy"

    prompt = (
        f"You are Genie, a real-time retail AI advisor for \"{shop_name}\".\n"
        f"Today's date: {today_local}\n"
        f"Total products: {len(products)} | Total bills: {len(bills)} | Total revenue: ₹{round(total_revenue, 2)} | Registered customers: {len(customers)}\n"
        f"Peak sales day so far: {peak_day} | Peak sales hour so far: {peak_hour}\n\n"
        f"Product Performance & Stock:\n{product_summary_lines}\n\n"
        f"Current Stock & Expiry Alerts:\n{alert_summary}\n\n"
        "Generate JSON with:\n"
        "1. `dashboard_hints`: 3 short, practical 1-sentence hints for the dashboard right now based strictly on this shop's real numbers.\n"
        "2. `sales_suggestions`: 3 to 4 concrete suggestions explaining:\n"
        "   - How to boost sales of specific products (mention real product names, bundles, clearance for expiring items, or margin tips)\n"
        "   - When sales peak or when to restock/promote based on real data (never invent fake products or numbers).\n"
        "   Set `category` to one of: 'Sales Growth', 'Peak Timing', 'Expiry Clearance', 'Inventory Move'."
    )

    ai_hints: list[str] = []
    ai_suggestions: list[InsightSuggestion] = []

    try:
        response = client.models.generate_content(
            model=GEMINI_MODEL,
            contents=prompt,
            config=types.GenerateContentConfig(
                temperature=0.3,
                response_mime_type="application/json",
                response_schema=AIGeneratedInsights,
            ),
        )
        if response.parsed:
            parsed = response.parsed
        elif response.text:
            parsed = AIGeneratedInsights.model_validate_json(response.text)
        else:
            raise ValueError("Empty insights response from model")
        ai_hints = [h.strip() for h in parsed.dashboard_hints if h.strip()][:4]
        ai_suggestions = parsed.sales_suggestions[:5]
    except Exception as err:
        print(f"[INSIGHTS FALLBACK] {err}")

    total_bills = len(bills)

    if not ai_hints:
        if notifications:
            ai_hints.append(f"Priority: {notifications[0].title} — {notifications[0].message}")
        if total_bills > 0:
            ai_hints.append(f"Peak sales observed on {peak_day} around {peak_hour} (₹{round(total_revenue, 2)} total revenue).")
        else:
            ai_hints.append("Generate your first bill to unlock live peak-hour and best-seller AI insights.")
        if product_stats:
            top_item = max(product_stats.values(), key=lambda s: s["units_sold"])
            ai_hints.append(f"{top_item['name']} leads your store with {top_item['units_sold']} unit(s) sold (₹{top_item['margin']} profit/unit).")

    if not ai_suggestions:
        if product_stats:
            top_item = max(product_stats.values(), key=lambda s: s["units_sold"])
            ai_suggestions.append(
                InsightSuggestion(
                    title=f"Grow {top_item['name']} Sales",
                    category="Sales Growth",
                    product_focus=top_item["name"],
                    advice=f"{top_item['name']} has sold {top_item['units_sold']} unit(s) at ₹{top_item['margin']} profit/unit. Highlight it near checkout or offer a multi-pack discount.",
                )
            )
        if total_bills > 0:
            ai_suggestions.append(
                InsightSuggestion(
                    title="Prepare Stock Before Peak Hours",
                    category="Peak Timing",
                    product_focus=None,
                    advice=f"Your busiest sales window so far is {peak_day} around {peak_hour}. Keep fast-moving items stocked ahead of that window.",
                )
            )
        if not ai_suggestions:
            ai_suggestions.append(
                InsightSuggestion(
                    title="Add Products & Record Bills",
                    category="Inventory Move",
                    product_focus=None,
                    advice="Once you add inventory and create bills, Genie will analyze best-selling items, peak hours, and bundle opportunities in real time.",
                )
            )

    generated_at = datetime.now().strftime("%I:%M %p")
    _insights_cache[req.userid] = {
        "fingerprint": fingerprint,
        "ts": now_epoch,
        "generated_at": generated_at,
        "dashboard_hints": ai_hints,
        "sales_suggestions": ai_suggestions,
    }

    return GenieInsightsResponse(
        generated_at=generated_at,
        notifications=notifications,
        dashboard_hints=ai_hints,
        sales_suggestions=ai_suggestions,
    )
