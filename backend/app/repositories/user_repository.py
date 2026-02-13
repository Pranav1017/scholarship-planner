from datetime import datetime
from typing import Optional

from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorCollection

from app.db import get_user_collection
from app.schemas.user import UserInDB


def _serialize_user(doc: dict) -> UserInDB:
    """
    Convert a raw MongoDB document into a UserInDB model.

    For legacy records that may not have first_name/last_name populated,
    fall back to generic values so validation still succeeds.
    """
    first_name = doc.get("first_name") or "User"
    last_name = doc.get("last_name") or "Account"

    return UserInDB(
        id=str(doc["_id"]),
        first_name=first_name,
        last_name=last_name,
        email=doc["email"],
        hashed_password=doc["hashed_password"],
        notifications_enabled=doc.get("notifications_enabled", True),
        created_at=doc.get("created_at", datetime.utcnow()),
        updated_at=doc.get("updated_at", datetime.utcnow()),
    )


def _normalize_id(user_id: str) -> ObjectId:
    return ObjectId(user_id)


def _get_collection() -> AsyncIOMotorCollection:
    return get_user_collection()


async def get_user_by_email(email: str) -> Optional[UserInDB]:
    collection = _get_collection()
    doc = await collection.find_one({"email": email})
    if not doc:
        return None
    return _serialize_user(doc)


async def get_user_by_id(user_id: str) -> Optional[UserInDB]:
    collection = _get_collection()
    try:
        oid = _normalize_id(user_id)
    except Exception:
        return None

    doc = await collection.find_one({"_id": oid})
    if not doc:
        return None
    return _serialize_user(doc)


async def create_user(
    first_name: str,
    last_name: str,
    email: str,
    hashed_password: str,
    notifications_enabled: bool = True,
) -> UserInDB:
    collection = _get_collection()
    now = datetime.utcnow()

    user_doc = {
        "first_name": first_name,
        "last_name": last_name,
        "email": email,
        "hashed_password": hashed_password,
        "notifications_enabled": notifications_enabled,
        "created_at": now,
        "updated_at": now,
    }

    result = await collection.insert_one(user_doc)
    user_doc["_id"] = result.inserted_id
    return _serialize_user(user_doc)