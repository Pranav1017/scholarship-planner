from datetime import datetime
from typing import Optional

from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorCollection

from app.db import get_database
from app.schemas.profile import ProfileInDB


PROFILE_COLLECTION_NAME = "profiles"


def _get_collection() -> AsyncIOMotorCollection:
    db = get_database()
    return db[PROFILE_COLLECTION_NAME]


async def ensure_profile_indexes() -> None:
    """
    Create indexes for the profiles collection.

    - Unique index on user_id so each user has at most one profile.
    """
    collection = _get_collection()
    await collection.create_index("user_id", unique=True)


def _serialize_profile(doc: dict) -> ProfileInDB:
    return ProfileInDB(
        id=str(doc["_id"]),
        user_id=str(doc["user_id"]),
        age=doc.get("age"),
        citizenship=doc.get("citizenship"),
        income_range=doc.get("income_range"),
        region=doc.get("region"),
        intended_major=doc.get("intended_major"),
        created_at=doc.get("created_at", datetime.utcnow()),
        updated_at=doc.get("updated_at", datetime.utcnow()),
    )


async def get_profile_by_user_id(user_id: str) -> Optional[ProfileInDB]:
    """
    Fetch the profile document for a given user_id, if it exists.

    Some historical data may have stored user_id as an ObjectId instead of a
    plain string. To be resilient, we attempt to match on both representations.
    """
    collection = _get_collection()

    # Always try the string form first (this is what current code writes).
    candidates = [user_id]

    # If user_id looks like a valid ObjectId, also try that form so we can
    # read older documents that stored user_id as an ObjectId.
    try:
        oid = ObjectId(user_id)
    except Exception:
        oid = None

    if oid is not None:
        candidates.append(oid)

    doc = await collection.find_one({"user_id": {"$in": candidates}})
    if not doc:
        return None

    return _serialize_profile(doc)


async def upsert_profile_for_user(
    user_id: str,
    *,
    age: Optional[int] = None,
    citizenship: Optional[str] = None,
    income_range: Optional[str] = None,
    region: Optional[str] = None,
    intended_major: Optional[str] = None,
) -> ProfileInDB:
    """
    Create or update the current user's profile.

    If a profile already exists for this user_id, it will be updated;
    otherwise a new document will be inserted.

    To handle legacy data where user_id might have been stored as an ObjectId,
    we upsert against either the string or ObjectId representation.
    """
    collection = _get_collection()
    now = datetime.utcnow()

    update_doc = {
        "age": age,
        "citizenship": citizenship,
        "income_range": income_range,
        "region": region,
        "intended_major": intended_major,
        "updated_at": now,
    }

    # Remove keys with value None so we don't overwrite with null unless explicitly desired
    update_doc = {k: v for k, v in update_doc.items() if v is not None}

    # Build a query that matches both string and ObjectId forms of user_id.
    query: dict = {"user_id": user_id}
    try:
        oid = ObjectId(user_id)
    except Exception:
        oid = None

    if oid is not None:
        query = {"$or": [{"user_id": user_id}, {"user_id": oid}]}

    result = await collection.find_one_and_update(
        query,
        {
            "$set": update_doc,
            "$setOnInsert": {
                "user_id": user_id,
                "created_at": now,
            },
        },
        upsert=True,
        return_document=True,
    )

    # Motor's find_one_and_update with return_document=True returns a raw dict
    if result is None:
        # As a fallback (should not normally happen), fetch it explicitly
        doc = await collection.find_one(query)
    else:
        doc = result

    if doc is None:
        raise RuntimeError("Failed to create or update profile document")

    return _serialize_profile(doc)