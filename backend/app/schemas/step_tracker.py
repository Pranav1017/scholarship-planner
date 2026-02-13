from __future__ import annotations

from datetime import date as dt_date, datetime

from pydantic import BaseModel, Field


class StepTrackerEntryBase(BaseModel):
    """Base fields for a per-step progress tracker row."""

    scholarship_id: str = Field(..., description="ID of the scholarship this step belongs to")
    scholarship_short_name: str = Field(
        ...,
        description="Short name or abbreviation of the scholarship for display",
    )
    step_id: str = Field(..., description="ID of the planner step this row tracks")
    step_label: str = Field(..., description="Display label of the step")
    in_progress: bool = Field(
        default=False,
        description="Whether the user has marked this step as in progress",
    )
    completed: bool = Field(
        default=False,
        description="Whether the user has marked this step as completed",
    )
    due_date: dt_date | None = Field(
        default=None,
        description="Planned completion date for this step (if available)",
    )


class StepTrackerEntryCreatePayload(BaseModel):
    """Payload for replacing all step tracker entries for a scholarship."""

    steps: list[StepTrackerEntryBase] = Field(
        default_factory=list,
        description="Complete list of tracker rows for this scholarship",
    )


class StepTrackerEntryInDB(StepTrackerEntryBase):
    """Internal representation of a step-tracker entry stored in MongoDB."""

    id: str
    user_id: str
    created_at: datetime
    updated_at: datetime


class StepTrackerEntryPublic(StepTrackerEntryBase):
    """Public representation of a step-tracker entry returned via API."""

    id: str
    user_id: str
    created_at: datetime
    updated_at: datetime