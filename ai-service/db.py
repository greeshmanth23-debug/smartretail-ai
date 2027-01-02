import os
import certifi
from dotenv import load_dotenv
from pymongo import MongoClient

load_dotenv()

_db = None


def get_db():
    """Return the cached MongoDB database handle (connected lazily on first use)."""
    global _db
    if _db is None:
        mongo_uri = os.getenv("MONGODB_URI")
        if not mongo_uri:
            raise RuntimeError("MONGODB_URI is not set in ai-service/.env")
        client = MongoClient(mongo_uri, tlsCAFile=certifi.where())
        _db = client.get_default_database()
    return _db
