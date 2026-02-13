from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field


class ProfileBase(BaseModel):
    """
    Core eligibility inputs for scholarship matching.

    This is intentionally aligned with Sprint 2 requirements and the PRD:
    - age
    - citizenship / residency
    - income range
    - region (e.g., state / country region)
    - intended major or field of study
    """

    age: Optional[int] = Field(
        default=None,
        ge=13,
        le=120,
        description="Age of the student in years",
    )
    citizenship: Optional[str] = Field(
        default=None,
        max_length=100,
        description="Citizenship or residency status (e.g., US Citizen, Permanent Resident)",
    )
    income_range: Optional[str] = Field(
        default=None,
        max_length=100,
        description="Household income band (e.g., '<$40k', '$40k–$80k', '>$80k')",
    )
    region: Optional[str] = Field(
        default=None,
        max_length=100,
        description="Geographic region or state relevant to eligibility",
    )
    intended_major: Optional[str] = Field(
        default=None,
        max_length=200,
        description="Intended major or field of study (e.g., Computer Science)",
    )


class ProfileCreate(ProfileBase):
    """
    Payload for creating/updating the current user's profile.
    """
    # In Sprint 2 we treat create/update with the same shape.


class ProfileInDB(ProfileBase):
    """
    Internal representation of a profile document stored in MongoDB.
    """

    id: str = Field(..., description="MongoDB document ID as a string")
    user_id: str = Field(..., description="ID of the owning user")
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class ProfilePublic(ProfileBase):
    """
    Profile shape returned to the client.
    """

    id: str = Field(..., description="MongoDB document ID as a string")
    user_id: str
    created_at: datetime
    updated_at: datetime


class SavedProfileBase(ProfileBase):
    """
    Base fields for a *named* saved profile variant.

    This represents a snapshot of eligibility inputs that the user can
    save under a specific display name and later reload from the UI.
    """

    name: str = Field(
        ...,
        max_length=200,
        description="Display name for this saved eligibility profile",
    )


class SavedProfileCreate(SavedProfileBase):
    """
    Payload for creating a new saved profile for the current user.
    """
    # Same shape as SavedProfileBase for now.


class SavedProfileInDB(SavedProfileBase):
    """
    Internal representation of a saved profile document stored in MongoDB.
    """

    id: str = Field(..., description="MongoDB document ID as a string")
    user_id: str = Field(..., description="ID of the owning user")
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class SavedProfilePublic(SavedProfileBase):
    """
    Saved profile shape returned to the client.
    """

    id: str = Field(..., description="MongoDB document ID as a string")
    user_id: str
    created_at: datetime
    updated_at: datetime