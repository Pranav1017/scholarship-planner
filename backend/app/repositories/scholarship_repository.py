from datetime import datetime
from typing import List, Optional

from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorCollection

from app.db import get_database
from app.schemas.scholarship import ScholarshipInDB, ScholarshipBase


SCHOLARSHIP_COLLECTION_NAME = "scholarship_planner"


def _get_collection() -> AsyncIOMotorCollection:
    db = get_database()
    return db[SCHOLARSHIP_COLLECTION_NAME]


async def ensure_scholarship_indexes() -> None:
    """
    Create indexes for the scholarships collection.

    - Index on (year, is_active) for current-year active filtering.
    - Index on deadline_at for sorting by deadline.
    """
    collection = _get_collection()
    await collection.create_index([("year", 1), ("is_active", 1)])
    await collection.create_index("deadline_at")


def _serialize(doc: dict) -> ScholarshipInDB:
    """
    Normalize a raw MongoDB scholarship document into ScholarshipInDB.

    Supports both the internal schema (name/award_amount/etc.) and the
    external/seed schema from Scholarships.json (title/amount/etc.).
    """
    # Name / title
    name = doc.get("name") or doc.get("title") or "Untitled Scholarship"

    # Award amount
    award_amount = doc.get("award_amount")
    if award_amount is None:
        award_amount = doc.get("amount")

    # Active flag
    is_active = doc.get("is_active")
    if is_active is None:
        is_active = doc.get("active", True)

    # Age
    min_age = doc.get("min_age", doc.get("minAge"))
    max_age = doc.get("max_age", doc.get("maxAge"))

    # Eligibility fields
    citizenship_required = doc.get("citizenship_required", doc.get("citizenship"))
    eligible_regions = doc.get("eligible_regions", doc.get("regions"))
    eligible_majors = doc.get("eligible_majors", doc.get("majors"))
    income_band_required = doc.get("income_band_required", doc.get("incomeBand"))

    # Application URL
    application_url = doc.get("application_url", doc.get("applicationUrl"))

    return ScholarshipInDB(
        id=str(doc["_id"]),
        name=name,
        provider=doc.get("provider"),
        description=doc.get("description"),
        award_amount=award_amount,
        currency=doc.get("currency", "USD"),
        deadline_at=doc.get("deadline_at"),
        year=doc.get("year"),
        is_active=is_active,
        min_age=min_age,
        max_age=max_age,
        citizenship_required=citizenship_required,
        eligible_regions=eligible_regions,
        eligible_majors=eligible_majors,
        income_band_required=income_band_required,
        requirements=doc.get("requirements", []),
        application_url=application_url,
        created_at=doc.get("created_at", datetime.utcnow()),
        updated_at=doc.get("updated_at", datetime.utcnow()),
    )


async def get_scholarship_by_id(scholarship_id: str) -> Optional[ScholarshipInDB]:
    collection = _get_collection()
    try:
        oid = ObjectId(scholarship_id)
    except Exception:
        return None

    doc = await collection.find_one({"_id": oid})
    if not doc:
        return None
    return _serialize(doc)


async def list_active_scholarships_for_year(year: int) -> List[ScholarshipInDB]:
    """
    Return all active scholarships for the given application year.

    NOTE:
    - We intentionally do NOT filter on `is_active` at the database level,
      because some seeded documents (e.g., from Scholarships.json) may only
      have the legacy `active` flag instead of `is_active`.
    - The `_serialize` helper normalizes both `active` and `is_active` into
      the `ScholarshipInDB.is_active` field.
    - The final eligibility gate in `_scholarship_matches_profile` then checks
      `scholarship.is_active` so inactive scholarships are still excluded.
    """
    collection = _get_collection()
    cursor = collection.find(
        {
            "year": year,
        }
    )
    results: List[ScholarshipInDB] = []
    async for doc in cursor:
        results.append(_serialize(doc))
    return results


async def list_all_scholarships_ordered_by_award_amount() -> List[ScholarshipInDB]:
    """
    Return all scholarships, ordered by award/amount descending.

    We sort by the raw `amount` field used in the seeded data; the serializer
    maps that into `award_amount` on ScholarshipInDB.
    """
    collection = _get_collection()
    cursor = collection.find().sort("amount", -1)
    results: List[ScholarshipInDB] = []
    async for doc in cursor:
        results.append(_serialize(doc))
    return results


async def seed_scholarships_if_empty(seeds: list[ScholarshipBase]) -> int:
    """
    Seed the scholarships collection with an initial dataset if it is empty.

    Returns the number of documents inserted (0 if collection already had data).
    """
    collection = _get_collection()
    existing_count = await collection.estimated_document_count()
    if existing_count > 0:
        return 0

    now = datetime.utcnow()
    docs = []
    for s in seeds:
        doc = s.model_dump()
        doc["created_at"] = now
        doc["updated_at"] = now
        docs.append(doc)

    if not docs:
        return 0

    result = await collection.insert_many(docs)
    return len(result.inserted_ids)