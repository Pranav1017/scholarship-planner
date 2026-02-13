from __future__ import annotations

from typing import List

from fastapi import APIRouter, Depends, status

from app.repositories.step_tracker_repository import (
    ensure_step_tracker_indexes,
    list_entries_for_user_and_scholarship,
    replace_entries_for_scholarship,
)
from app.schemas.step_tracker import (
    StepTrackerEntryBase,
    StepTrackerEntryCreatePayload,
    StepTrackerEntryPublic,
)
from app.schemas.user import UserInDB
from app.security.auth import get_current_user


router = APIRouter(prefix="/api/v1/step-tracker", tags=["step-tracker"])


@router.on_event("startup")
async def _ensure_indexes() -> None:
    """
    Best-effort index creation for the step tracker database.
    """
    await ensure_step_tracker_indexes()


@router.get(
    "/scholarships/{scholarship_id}/steps",
    response_model=list[StepTrackerEntryPublic],
    status_code=status.HTTP_200_OK,
    summary="List step tracker entries for a scholarship",
)
async def list_step_tracker_entries_for_scholarship(
    scholarship_id: str,
    current_user: UserInDB = Depends(get_current_user),
) -> list[StepTrackerEntryPublic]:
    """
    Return all step tracker entries for the authenticated user for a specific scholarship.
    """
    entries = await list_entries_for_user_and_scholarship(
        user_id=str(current_user.id),
        scholarship_id=scholarship_id,
    )
    return [StepTrackerEntryPublic(**e.model_dump()) for e in entries]


@router.post(
    "/scholarships/{scholarship_id}/steps",
    response_model=list[StepTrackerEntryPublic],
    status_code=status.HTTP_200_OK,
    summary="Replace step tracker entries for a scholarship",
)
async def upsert_step_tracker_entries_for_scholarship(
    scholarship_id: str,
    payload: StepTrackerEntryCreatePayload,
    current_user: UserInDB = Depends(get_current_user),
) -> list[StepTrackerEntryPublic]:
    """
    Replace all step tracker entries for the given scholarship for the current user.

    The frontend sends the full list of tracker rows (step label, in-progress,
    completed, due_date) for the selected scholarship. This endpoint overwrites
    any previous entries for that scholarship for this user.
    """
    normalized_steps: List[StepTrackerEntryBase] = []
    for s in payload.steps:
        normalized_steps.append(
            StepTrackerEntryBase(
                scholarship_id=scholarship_id,
                scholarship_short_name=s.scholarship_short_name,
                step_id=s.step_id,
                step_label=s.step_label,
                in_progress=s.in_progress,
                completed=s.completed,
                due_date=s.due_date,
            )
        )

    inserted = await replace_entries_for_scholarship(
        user_id=str(current_user.id),
        scholarship_id=scholarship_id,
        steps=normalized_steps,
    )

    return [StepTrackerEntryPublic(**e.model_dump()) for e in inserted]