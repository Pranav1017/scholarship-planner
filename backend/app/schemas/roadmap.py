from __future__ import annotations

from datetime import date as dt_date, datetime

from pydantic import BaseModel, Field


class RoadmapTaskBase(BaseModel):
    """Base fields for a roadmap task (per scholarship step on a specific day)."""

    scholarship_id: str = Field(..., description="ID of the scholarship this task belongs to")
    scholarship_short_name: str = Field(
        ...,
        description="Short name or abbreviation of the scholarship for display and tooltips",
    )
    step_id: str = Field(..., description="Client-generated ID for this planner step row")
    step_label: str = Field(..., description="Label/name of the step (e.g., Draft essay)")
    note: str | None = Field(
        default=None,
        description="Optional notes for this step",
    )
    date: dt_date = Field(..., description="Planned completion date for this step")
    notification_emails: list[str] | None = Field(
        default=None,
        description=(
            "Notification email addresses to use for Google Calendar integration for this "
            "scholarship. Stored redundantly on each task document for simpler retrieval."
        ),
    )


class RoadmapTaskCreatePayload(BaseModel):
    """Payload for replacing all roadmap tasks for a given scholarship."""

    tasks: list[RoadmapTaskBase] = Field(
        default_factory=list,
        description="Complete list of tasks the user has planned for this scholarship",
    )
    notification_emails: list[str] | None = Field(
        default=None,
        description=(
            "Notification email addresses that should receive Google Calendar events for this "
            "scholarship's roadmap. Applied to all tasks for this scholarship."
        ),
    )


class RoadmapTaskInDB(RoadmapTaskBase):
    """Internal representation of a roadmap task stored in MongoDB."""

    id: str
    user_id: str
    created_at: datetime
    updated_at: datetime


class RoadmapTaskPublic(RoadmapTaskBase):
    """Public representation of a roadmap task returned via API."""

    id: str
    user_id: str
    created_at: datetime
    updated_at: datetime