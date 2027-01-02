import base64
from datetime import datetime, timezone
import os
import re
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
        parsed = response.parsed or VoiceBillResponse.model_validate_json(response.text)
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
