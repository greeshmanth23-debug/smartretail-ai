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


def _normalize_phrase(text: str) -> str:
    return " ".join(text.strip().lower().split())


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
        phrase = _normalize_phrase(raw_phrase)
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
    learned_memories = list(
        db["voice_memories"].find({"userid": req.userid}).sort("hits", -1).limit(30)
    )

    products_by_id = {p["productid"]: p for p in product_catalog}
    products_by_name = {p["productname"].strip().lower(): p for p in product_catalog}
    alias_to_product = {}
    for mem in learned_memories:
        pid = mem.get("productid")
        if pid in products_by_id and mem.get("phrase"):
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
        "Common Telugu / Indian English number words to convert to integers:\n"
        "- okati / oka / ఒకటి = 1\n"
        "- rendu / రెండు / to / too = 2\n"
        "- moodu / మూడు = 3\n"
        "- naalugu / nalugu / నాలుగు = 4\n"
        "- aidu / ఐదు = 5\n"
        "- aaru / ఆరు = 6\n"
        "- edu / ఏడు = 7\n"
        "- enimidi / ఎనిమిది = 8\n"
        "- tommidi / తొమ్మిది = 9\n"
        "- padi / పది = 10\n"
        "- dozen = 12, half dozen = 6\n\n"
        f"Most Frequently Billed Daily Items in \"{shop_name}\" (prefer these when noisy speech sounds close):\n"
        f"{top_daily_lines}\n\n"
        f"Learned Spoken Aliases Specific to \"{shop_name}\":\n"
        f"{alias_lines}\n\n"
        "Full Store Product Catalog (match singular/plural, phonetic spellings in noise, and Telugu names):\n"
        f"{catalog_lines}\n\n"
        "Registered Customers:\n"
        f"{customer_lines}\n\n"
        "Instructions:\n"
        "1. Write the COMPLETE verbatim words heard in `transcript`, INCLUDING trailing finish words like 'done', 'chalu', 'chaalu', 'bill', or 'చాలు' — never drop them from `transcript`.\n"
        "2. For each requested item matching a learned alias or catalog product, output its exact `productid`, "
        "exact `productname` from the catalog, and integer `quantity` (use 1 only if no number was spoken).\n"
        "3. Put `customer_id` ONLY if a registered customer name was clearly spoken, otherwise null.\n"
        "4. If the speaker says 'chalu', 'chaalu', 'చాలు', 'done', or 'bill' to finish the order, "
        "set `should_finalize` to true and do NOT treat those words as product names in `unmatched`.\n"
        "5. Put any spoken item NOT in the catalog (excluding finish words like chalu/done/bill) into `unmatched`."
    )

    try:
        response = client.models.generate_content(
            model=GEMINI_MODEL,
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
