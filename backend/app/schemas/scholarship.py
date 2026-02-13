from datetime import datetime, date
from typing import List, Optional

from pydantic import BaseModel, Field, HttpUrl


class RequirementItem(BaseModel):
    """
    Single requirement item for a scholarship, e.g.:
    - Essay
    - Transcript
    - Recommendation letter
    """

    code: str = Field(
        ...,
        description="Machine-friendly requirement code (e.g. 'essay', 'transcript')",
        max_length=100,
    )
    label: str = Field(
        ...,
        description="Human-readable label for the requirement",
        max_length=200,
    )
    description: Optional[str] = Field(
        default=None,
        description="Optional description or instructions for this requirement",
        max_length=2000,
    )


class ScholarshipBase(BaseModel):
    """
    Core scholarship fields needed for catalog + matching (Sprint 2).
    """

    name: str = Field(..., max_length=200, description="Scholarship name/title")
    provider: Optional[str] = Field(
        default=None,
        max_length=200,
        description="Organization or provider offering the scholarship",
    )
    description: Optional[str] = Field(
        default=None,
        max_length=4000,
        description="Short description of the scholarship",
    )
    award_amount: Optional[float] = Field(
        default=None,
        ge=0,
        description="Award amount in USD (if known)",
    )
    currency: str = Field(
        default="USD",
        max_length=8,
        description="Currency code for the award amount",
    )
    deadline_at: Optional[date] = Field(
        default=None,
        description="Application deadline date",
    )
    year: Optional[int] = Field(
        default=None,
        description="Application year this scholarship applies to",
    )
    is_active: bool = Field(
        default=True,
        description="Whether this scholarship is active for matching",
    )

    # Eligibility knobs for Sprint 2 matching rules
    # Relaxed lower bound to support existing seed data that includes age 12.
    min_age: Optional[int] = Field(
        default=None,
        ge=0,
        le=120,
        description="Minimum age for eligibility",
    )
    max_age: Optional[int] = Field(
        default=None,
        ge=0,
        le=120,
        description="Maximum age for eligibility",
    )
    citizenship_required: Optional[str] = Field(
        default=None,
        max_length=100,
        description="Citizenship / residency requirement (if any)",
    )
    eligible_regions: Optional[List[str]] = Field(
        default=None,
        description="List of regions/states/countries eligible",
    )
    eligible_majors: Optional[List[str]] = Field(
        default=None,
        description="List of intended majors / fields that qualify",
    )
    income_band_required: Optional[str] = Field(
        default=None,
        max_length=100,
        description="Required income band for eligibility (if any)",
    )

    requirements: List[RequirementItem] = Field(
        default_factory=list,
        description="List of high-level application requirements",
    )
    application_url: Optional[HttpUrl] = Field(
        default=None,
        description="Official application URL",
    )


class ScholarshipInDB(ScholarshipBase):
    id: str = Field(..., description="MongoDB document ID as a string")
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class ScholarshipPublic(ScholarshipBase):
    id: str
    created_at: datetime
    updated_at: datetime