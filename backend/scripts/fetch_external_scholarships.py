"""
Utility script to fetch external scholarship data from the internet and
store it in MongoDB using the existing Scholarship schema and repository.

Usage (from the backend directory):

    # 1. Ensure .env has:
    #    - MONGODB_URI=...
    #    - SCHOLARSHIP_SOURCE_URL=https://your-json-endpoint.example.com/scholarships.json
    #
    # 2. Install requests if needed:
    #    pip install requests python-dotenv
    #
    # 3. Run:
    #    python scripts/fetch_external_scholarships.py

This script expects the external JSON to be an array of objects with
fields that can be mapped into ScholarshipBase. A suggested shape:

[
  {
    "title": "STEM Excellence Scholarship",
    "provider": "Example Foundation",
    "description": "Merit-based scholarship for STEM majors.",
    "amount": 5000,
    "currency": "USD",
    "deadline": "2026-01-15",
    "year": 2026,
    "active": true,
    "minAge": 17,
    "maxAge": 25,
    "citizenship": "US Citizen",
    "regions": ["California"],
    "majors": ["Computer Science", "Engineering"],
    "incomeBand": "<$80k",
    "applicationUrl": "https://example.org/scholarship/apply",
    "requirements": [
      {
        "code": "essay",
        "label": "Personal essay",
        "description": "500–750 words on your academic goals."
      },
      {
        "code": "transcript",
        "label": "Transcript"
      }
    ]
  }
]

You can adapt the mapping below if your external data uses different keys.
"""

from __future__ import annotations

import asyncio
import os
from datetime import date, datetime
from pathlib import Path
from typing import Any, Dict, List

import requests
from dotenv import load_dotenv

from app.schemas.scholarship import RequirementItem, ScholarshipBase
from app.repositories.scholarship_repository import seed_scholarships_if_empty


def load_env() -> None:
    """Load .env from the backend directory."""
    env_path = Path(__file__).resolve().parent.parent / ".env"
    load_dotenv(env_path)


def parse_date(value: Any) -> date | None:
    """Parse a YYYY-MM-DD string into a date, or return None."""
    if not value:
        return None
    if isinstance(value, date):
        return value
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, str):
        try:
            return date.fromisoformat(value)
        except ValueError:
            return None
    return None


def map_requirement(item: Dict[str, Any]) -> RequirementItem:
    """
    Map a raw requirement dict into a RequirementItem.

    If your external data only has a string, you can normalize it into:
    { "code": "essay", "label": "Essay" } before calling this function.
    """
    code = item.get("code") or item.get("id") or item.get("type") or "custom"
    label = item.get("label") or item.get("name") or str(code).title()
    description = item.get("description")
    return RequirementItem(code=str(code), label=str(label), description=description)


def map_external_record_to_scholarship(raw: Dict[str, Any]) -> ScholarshipBase:
    """
    Map a single external JSON record into ScholarshipBase.

    Adjust the keys in this function if your external JSON uses different names.
    """
    requirements_raw = raw.get("requirements") or []
    # Normalize string requirements into objects if needed
    normalized_requirements: List[RequirementItem] = []
    for r in requirements_raw:
        if isinstance(r, str):
            normalized_requirements.append(
                RequirementItem(code=r.lower().replace(" ", "_"), label=r)
            )
        elif isinstance(r, dict):
            normalized_requirements.append(map_requirement(r))

    return ScholarshipBase(
        name=raw.get("title") or raw.get("name") or "Untitled Scholarship",
        provider=raw.get("provider"),
        description=raw.get("description"),
        award_amount=raw.get("amount"),
        currency=raw.get("currency") or "USD",
        deadline_at=parse_date(raw.get("deadline")),
        year=raw.get("year"),
        is_active=bool(raw.get("active", True)),
        min_age=raw.get("minAge"),
        max_age=raw.get("maxAge"),
        citizenship_required=raw.get("citizenship"),
        eligible_regions=raw.get("regions") or raw.get("eligibleRegions"),
        eligible_majors=raw.get("majors") or raw.get("eligibleMajors"),
        income_band_required=raw.get("incomeBand"),
        requirements=normalized_requirements,
        application_url=raw.get("applicationUrl"),
    )


def fetch_external_scholarships() -> List[Dict[str, Any]]:
    """
    Fetch raw scholarship data from an external JSON endpoint.

    Controlled via SCHOLARSHIP_SOURCE_URL in .env.
    """
    url = os.getenv("SCHOLARSHIP_SOURCE_URL")
    if not url:
        raise RuntimeError(
            "SCHOLARSHIP_SOURCE_URL is not configured. "
            "Set it in backend/.env to point to your external JSON feed."
        )

    resp = requests.get(url, timeout=15)
    resp.raise_for_status()
    data = resp.json()

    if not isinstance(data, list):
        raise RuntimeError(
            f"Expected external data to be a JSON array, got {type(data).__name__}"
        )

    return data  # type: ignore[return-value]


async def main() -> None:
    load_env()

    print("Fetching external scholarship data...")
    raw_items = fetch_external_scholarships()
    print(f"Fetched {len(raw_items)} raw records")

    seeds: List[ScholarshipBase] = []
    for raw in raw_items:
        try:
            seeds.append(map_external_record_to_scholarship(raw))
        except Exception as exc:
            # Skip bad records but continue; you can log or print the error
            print(f"Skipping record due to error: {exc!r}")

    if not seeds:
        print("No valid scholarship records to insert.")
        return

    print("Seeding scholarships into MongoDB (only if collection is empty)...")
    inserted = await seed_scholarships_if_empty(seeds)
    print(f"Inserted {inserted} scholarships")


if __name__ == "__main__":
    asyncio.run(main())