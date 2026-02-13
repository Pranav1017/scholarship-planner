from datetime import datetime
from typing import List, Optional

from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorCollection

from app.db import get_database
from app.schemas.profile import SavedProfileInDB

SAVED_PROFILE_COLLECTION_NAME = "saved_profiles"


def _get_collection() -> AsyncIOMotorCollection:
    db = get_database()
    return db[SAVED_PROFILE_COLLECTION_NAME]


def _serialize_saved_profile(doc: dict) -> SavedProfileInDB:
    return SavedProfileInDB(
        id=str(doc["_id"]),
        user_id=str(doc["user_id"]),
        name=doc["name"],
        age=doc.get("age"),
        citizenship=doc.get("citizenship"),
        income_range=doc.get("income_range"),
        region=doc.get("region"),
        intended_major=doc.get("intended_major"),
        created_at=doc.get("created_at", datetime.utcnow()),
        updated_at=doc.get("updated_at", datetime.utcnow()),
    )


async def list_saved_profiles_for_user(user_id: str) -> List[SavedProfileInDB]:
    """
    Return all saved profiles for a given user, ordered by most recently updated first.
    """
    collection = _get_collection()
    cursor = collection.find({"user_id": user_id}).sort("updated_at", -1)
    docs: list[dict] = await cursor.to_list(length=None)
    return [_serialize_saved_profile(doc) for doc in docs]


async def create_saved_profile_for_user(
    user_id: str,
    *,
    name: str,
    age: Optional[int] = None,
    citizenship: Optional[str] = None,
    income_range: Optional[str] = None,
    region: Optional[str] = None,
    intended_major: Optional[str] = None,
) -> SavedProfileInDB:
    """
    Create a new named saved profile snapshot for the given user.

    This does not affect the main /me profile; it stores a separate
    document that can be listed and re-loaded by name from the UI.
    """
    collection = _get_collection()
    now = datetime.utcnow()

    doc: dict = {
        "user_id": user_id,
        "name": name,
        "age": age,
        "citizenship": citizenship,
        "income_range": income_range,
        "region": region,
        "intended_major": intended_major,
        "created_at": now,
        "updated_at": now,
    }

    result = await collection.insert_one(doc)
    inserted = await collection.find_one({"_id": result.inserted_id})
    if inserted is None:
        raise RuntimeError("Failed to create saved profile document")

    return _serialize_saved_profile(inserted)


async def update_saved_profile_for_user(
    user_id: str,
    saved_profile_id: str,
    *,
    name: Optional[str] = None,
    age: Optional[int] = None,
    citizenship: Optional[str] = None,
    income_range: Optional[str] = None,
    region: Optional[str] = None,
    intended_major: Optional[str] = None,
) -> SavedProfileInDB:
    """
    Update an existing named saved profile snapshot for the given user.

    Only the specified fields will be updated; unspecified fields will be left
    unchanged in the stored document.

    This operation is restricted to the owner (user_id) and the given
    saved_profile_id.
    """
    collection = _get_collection()
    now = datetime.utcnow()

    try:
        oid = ObjectId(saved_profile_id)
    except Exception as exc:  # pragma: no cover - defensive guard
        raise RuntimeError("Invalid saved profile id") from exc

    update_doc: dict = {
        "name": name,
        "age": age,
        "citizenship": citizenship,
        "income_range": income_range,
        "region": region,
        "intended_major": intended_major,
        "updated_at": now,
    }

    # Do not overwrite fields with None unless explicitly desired.
    update_doc = {k: v for k, v in update_doc.items() if v is not None}

    result = await collection.find_one_and_update(
        {"_id": oid, "user_id": user_id},
        {"$set": update_doc},
        return_document=True,
    )

    if result is None:
        raise RuntimeError("Saved profile not found for current user")

    return _serialize_saved_profile(result)