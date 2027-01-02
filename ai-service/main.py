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
