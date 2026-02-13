from __future__ import annotations

from datetime import date
from typing import List

from fastapi import APIRouter, Depends, status

from app.repositories.roadmap_repository import (
    ensure_roadmap_indexes,
    list_tasks_for_user,
    replace_tasks_for_scholarship,
)
from app.schemas.roadmap import (
    RoadmapTaskBase,
    RoadmapTaskCreatePayload,
    RoadmapTaskPublic,
)
from app.schemas.user import UserInDB
from app.security.auth import get_current_user


router = APIRouter(prefix="/api/v1/roadmap", tags=["roadmap"])


@router.on_event("startup")
async def _ensure_indexes() -> None:
    # Best-effort index creation; errors here should not block app startup.
    await ensure_roadmap_indexes()


@router.post(
    "/scholarships/{scholarship_id}/tasks",
    response_model=list[RoadmapTaskPublic],
    status_code=status.HTTP_200_OK,
    summary="Replace roadmap tasks for a scholarship",
)
async def upsert_roadmap_tasks_for_scholarship(
    scholarship_id: str,
    payload: RoadmapTaskCreatePayload,
    current_user: UserInDB = Depends(get_current_user),
) -> list[RoadmapTaskPublic]:
    """
    Replace all roadmap tasks for the given scholarship for the current user.

    The frontend should send the full list of steps/dates for a specific
    scholarship. This endpoint overwrites any previous roadmap entries for that
    scholarship for this user.

    If `notification_emails` is provided in the payload, it will be stored on each
    task document for this scholarship so that notification settings for Google
    Calendar can be retrieved later.
    """
    # Normalize tasks to ensure scholarship_id and short name match the URL/body.
    normalized_tasks: List[RoadmapTaskBase] = []
    for t in payload.tasks:
        normalized_tasks.append(
            RoadmapTaskBase(
                scholarship_id=scholarship_id,
                scholarship_short_name=t.scholarship_short_name,
                step_id=t.step_id,
                step_label=t.step_label,
                note=t.note,
                date=t.date,
                notification_emails=payload.notification_emails,
            )
        )

    inserted = await replace_tasks_for_scholarship(
        user_id=str(current_user.id),
        scholarship_id=scholarship_id,
        tasks=normalized_tasks,
    )

    return [
        RoadmapTaskPublic(**task.model_dump())
        for task in inserted
    ]


@router.get(
    "/tasks",
    response_model=list[RoadmapTaskPublic],
    status_code=status.HTTP_200_OK,
    summary="List all roadmap tasks for current user across scholarships",
)
async def list_my_roadmap_tasks(
    current_user: UserInDB = Depends(get_current_user),
) -> list[RoadmapTaskPublic]:
    """
    Return all roadmap tasks for the authenticated user across all scholarships.

    The frontend can use this to build a consolidated calendar view and
    color-code tasks per scholarship.
    """
    tasks = await list_tasks_for_user(user_id=str(current_user.id))
    return [
        RoadmapTaskPublic(**task.model_dump())
        for task in tasks
    ]