from __future__ import annotations

from datetime import datetime
from typing import Iterable, List

from motor.motor_asyncio import AsyncIOMotorCollection

from app.db import get_database
from app.schemas.step_tracker import (
    StepTrackerEntryBase,
    StepTrackerEntryInDB,
)

STEP_TRACKER_COLLECTION_NAME = "step_tracker_entries"


def _get_collection() -> AsyncIOMotorCollection:
    """
    Use a dedicated MongoDB database called "Steptracker" for step-tracking data.

    This keeps step progress tracking logically separated from the main
    scholarship_planner database and the Tracker (roadmap) database.
    """
    db = get_database("Steptracker")
    return db[STEP_TRACKER_COLLECTION_NAME]


async def ensure_step_tracker_indexes() -> None:
    """
    Create indexes for step tracker entries:

    - user_id + scholarship_id for quick lookup by user/scholarship.
    - date for due-date queries and weekly status.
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


def _serialize(doc: dict) -> StepTrackerEntryInDB:
    return StepTrackerEntryInDB(
        id=str(doc["_id"]),
        user_id=doc["user_id"],
        scholarship_id=doc["scholarship_id"],
        scholarship_short_name=doc["scholarship_short_name"],
        step_id=doc["step_id"],
        step_label=doc["step_label"],
        in_progress=doc.get("in_progress", False),
        completed=doc.get("completed", False),
        due_date=doc.get("due_date"),
        created_at=doc.get("created_at", datetime.utcnow()),
        updated_at=doc.get("updated_at", datetime.utcnow()),
    )


async def replace_entries_for_scholarship(
    *,
    user_id: str,
    scholarship_id: str,
    steps: Iterable[StepTrackerEntryBase],
) -> List[StepTrackerEntryInDB]:
    """
    Replace all step-tracker entries for a given (user_id, scholarship_id) pair
    with the provided list of steps.

    Intended to be called when the user saves progress from the
    "Track my Progress" table in Road to Success.
    """
    collection = _get_collection()

    # Delete existing entries for this scholarship and user
    await collection.delete_many(
        {
            "user_id": user_id,
            "scholarship_id": scholarship_id,
        }
    )

    now = datetime.utcnow()
    docs = []
    for s in steps:
        due_value = None
        if s.due_date is not None:
            # Store due date as a full datetime so PyMongo can encode it cleanly.
            due_value = datetime(s.due_date.year, s.due_date.month, s.due_date.day)

        doc = {
            "user_id": user_id,
            "scholarship_id": s.scholarship_id,
            "scholarship_short_name": s.scholarship_short_name,
            "step_id": s.step_id,
            "step_label": s.step_label,
            "in_progress": bool(s.in_progress),
            "completed": bool(s.completed),
            "due_date": due_value,
            "created_at": now,
            "updated_at": now,
        }
        docs.append(doc)

    if not docs:
        return []

    result = await collection.insert_many(docs)
    inserted_ids = result.inserted_ids

    cursor = collection.find({"_id": {"$in": inserted_ids}})
    out: List[StepTrackerEntryInDB] = []
    async for doc in cursor:
        out.append(_serialize(doc))
    return out


async def list_entries_for_user_and_scholarship(
    *,
    user_id: str,
    scholarship_id: str,
) -> List[StepTrackerEntryInDB]:
    """
    Return all step-tracker entries for a given user and scholarship.
    """
    collection = _get_collection()
    cursor = collection.find(
        {
            "user_id": user_id,
            "scholarship_id": scholarship_id,
        }
    ).sort("created_at", 1)
    results: List[StepTrackerEntryInDB] = []
    async for doc in cursor:
        results.append(_serialize(doc))
    return results