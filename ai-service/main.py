import base64
import os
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


SYSTEM_INSTRUCTION = (
    "You are Genie, the AI retail assistant for SmartRetail AI shopkeepers. "
    "Always use the provided tools to fetch real data from this shopkeeper's store "
    "(inventory, stock, expiry dates, sales, bills, profit, and customers) before answering "
    "any question about their business. Never invent or guess product names, counts, dates, "
    "or currency amounts. If a tool returns empty results, say so clearly. "
    "Format currency in ₹ (INR), keep replies concise and practical, and reply in the "
    "same language as the shopkeeper (English or Telugu)."
)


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
    shop_user = db["users"].find_one({"userid": req.userid}, {"_id": 1})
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

    clean_mime = req.mime_type.split(";")[0].strip() or "audio/webm"
    prompt = (
        "Listen to this retail shopkeeper or customer voice recording (it may be in English, "
        "Telugu, or a mix of both Telugu and English).\n"
        "1. Write what you heard in `transcript`.\n"
        "2. Match requested items ONLY to products in this store's catalog:\n"
        f"{product_catalog}\n"
        "3. Match a customer name ONLY if clearly mentioned from this customer list (otherwise null):\n"
        f"{customer_catalog}\n"
        "4. Put each matched item in `items` with its exact `productid`, `productname`, and integer `quantity` (default 1 if omitted).\n"
        "5. Put any spoken item name that does NOT exist in the catalog into `unmatched`.\n"
        "Never invent a productid or customerid."
    )

    try:
        response = client.models.generate_content(
            model=GEMINI_MODEL,
            contents=[
                types.Part.from_bytes(data=audio_bytes, mime_type=clean_mime),
                prompt,
            ],
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=VoiceBillResponse,
            ),
        )
        parsed = response.parsed or VoiceBillResponse.model_validate_json(response.text)

        products_by_id = {p["productid"]: p for p in product_catalog}
        products_by_name = {p["productname"].strip().lower(): p for p in product_catalog}
        valid_customer_ids = {c["customerid"] for c in customer_catalog}

        verified_items = []
        unmatched = list(parsed.unmatched)

        for item in parsed.items:
            matched = products_by_id.get(item.productid) or products_by_name.get(
                item.productname.strip().lower()
            )
            if not matched:
                unmatched.append(item.productname)
                continue
            qty = max(1, int(item.quantity or 1))
            verified_items.append(
                VoiceBillItem(
                    productid=matched["productid"],
                    productname=matched["productname"],
                    quantity=qty,
                )
            )

        verified_customer_id = (
            parsed.customer_id if parsed.customer_id in valid_customer_ids else None
        )

        return VoiceBillResponse(
            transcript=parsed.transcript,
            customer_id=verified_customer_id,
            items=verified_items,
            unmatched=unmatched,
        )
    except HTTPException:
        raise
    except Exception as err:
        raise HTTPException(status_code=500, detail=f"Voice billing error: {err}")
