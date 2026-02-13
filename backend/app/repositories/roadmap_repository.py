from __future__ import annotations

from datetime import datetime
from typing import Iterable, List

from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorCollection

from app.db import get_database
from app.schemas.roadmap import RoadmapTaskBase, RoadmapTaskInDB


ROADMAP_COLLECTION_NAME = "roadmap_tasks"


def _get_collection() -> AsyncIOMotorCollection:
    # Use a dedicated MongoDB database called "Tracker" for roadmap tracking data.
    db = get_database("Tracker")
    return db[ROADMAP_COLLECTION_NAME]


async def ensure_roadmap_indexes() -> None:
    """
    Create indexes for roadmap tasks:

    - user_id + scholarship_id for quick lookup by user/scholarship.
    - date for cross-scholarship daily views.
    """
    collection = _get_collection()
    await collection.create_index(
        [("user_id", 1), ("scholarship_id", 1)],
        name="user_scholarship_idx",
    )
    await collection.create_index(
        [("user_id", 1), ("date", 1)],
        name="user_date_idx",
    )


def _serialize(doc: dict) -> RoadmapTaskInDB:
    return RoadmapTaskInDB(
        id=str(doc["_id"]),
        user_id=doc["user_id"],
        scholarship_id=doc["scholarship_id"],
        scholarship_short_name=doc["scholarship_short_name"],
        step_id=doc["step_id"],
        step_label=doc["step_label"],
        note=doc.get("note"),
        date=doc["date"],
        notification_emails=doc.get("notification_emails"),
        created_at=doc.get("created_at", datetime.utcnow()),
        updated_at=doc.get("updated_at", datetime.utcnow()),
    )


async def replace_tasks_for_scholarship(
    *,
    user_id: str,
    scholarship_id: str,
    tasks: Iterable[RoadmapTaskBase],
) -> List[RoadmapTaskInDB]:
    """
    Replace all roadmap tasks for a given (user_id, scholarship_id) pair with
    the provided list of tasks.

    This is intended to be called when the user clicks "Sync" from the Road to
    Success planner UI for a specific scholarship.
    """
    collection = _get_collection()

    # Delete existing tasks for this scholarship
    await collection.delete_many(
        {
            "user_id": user_id,
            "scholarship_id": scholarship_id,
        }
    )

    now = datetime.utcnow()
    docs = []
    for t in tasks:
        # Store date as a full datetime so PyMongo can encode it cleanly.
        date_value = datetime(t.date.year, t.date.month, t.date.day)

        doc = {
            "user_id": user_id,
            "scholarship_id": t.scholarship_id,
            "scholarship_short_name": t.scholarship_short_name,
            "step_id": t.step_id,
            "step_label": t.step_label,
            "note": t.note,
            "date": date_value,
            "notification_emails": t.notification_emails,
            "created_at": now,
            "updated_at": now,
        }
        docs.append(doc)

    if not docs:
        return []

    result = await collection.insert_many(docs)
    inserted_ids = result.inserted_ids

    # Fetch inserted docs and serialize
    cursor = collection.find({"_id": {"$in": inserted_ids}})
    out: List[RoadmapTaskInDB] = []
    async for doc in cursor:
        out.append(_serialize(doc))
    return out


async def list_tasks_for_user(user_id: str) -> List[RoadmapTaskInDB]:
    """
    Return all roadmap tasks for a user across all scholarships.
    """
    collection = _get_collection()
    cursor = collection.find({"user_id": user_id})
    results: List[RoadmapTaskInDB] = []
    async for doc in cursor:
        results.append(_serialize(doc))
    return results


async def list_tasks_for_user_by_date(user_id: str, date_value) -> List[RoadmapTaskInDB]:
    """
    Return all roadmap tasks for a user on a specific date.
    """
    collection = _get_collection()
    cursor = collection.find({"user_id": user_id, "date": date_value})
    results: List[RoadmapTaskInDB] = []
    async for doc in cursor:
        results.append(_serialize(doc))
    return results