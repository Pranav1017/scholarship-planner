from __future__ import annotations

from datetime import date, timedelta
from typing import List, Sequence

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, EmailStr, Field

from app.schemas.user import UserInDB
from app.security.auth import get_current_user
from app.services.email_service import send_email
from app.repositories.roadmap_repository import list_tasks_for_user
from app.repositories.step_tracker_repository import (
    list_entries_for_user_and_scholarship,
)


router = APIRouter(prefix="/api/v1/notifications", tags=["notifications"])


class StepSummary(BaseModel):
    step_label: str = Field(..., description="Name/label of the step")
    in_progress: bool = Field(
        default=False, description="Whether the step is currently in progress"
    )
    completed: bool = Field(
        default=False, description="Whether the step has been completed"
    )
    due_date: str | None = Field(
        default=None,
        description="Due date in YYYY-MM-DD format, if available",
    )


class StepProgressNotificationPayload(BaseModel):
    scholarship_id: str = Field(..., description="ID of the scholarship")
    scholarship_short_name: str = Field(
        ..., description="Short display name of the scholarship"
    )
    notification_emails: List[EmailStr] = Field(
        ...,
        description="List of email addresses to notify",
        min_length=1,
    )
    steps: List[StepSummary] = Field(
        default_factory=list,
        description="Step summaries to include in the notification",
    )


def _build_email_subject(payload: StepProgressNotificationPayload) -> str:
    return f"[Scholarship Planner] Progress update for {payload.scholarship_short_name}"


def _build_email_body(
    payload: StepProgressNotificationPayload, user: UserInDB
) -> str:
    """
    Plain-text body used as a fallback for clients that do not render HTML.
    """
    lines: list[str] = []

    # Derive a friendly first name for greeting.
    first_name_source = getattr(user, "first_name", None) or user.email.split("@")[0]
    first_name = (
        first_name_source.split()[0].strip().title()
        if first_name_source
        else "Student"
    )

    # Formal greeting with clear separation.
    lines.append(f"Hello, {first_name},")
    lines.append("")
    lines.append(
        f"Here is your progress update for the scholarship: {payload.scholarship_short_name}"
    )
    lines.append("")

    # Compute current week window (Sunday–Saturday) in server-local date space.
    today = date.today()
    # Python weekday(): Monday=0..Sunday=6; we want Sunday=0..Saturday=6
    weekday_sun0 = (today.weekday() + 1) % 7
    start_of_week = today - timedelta(days=weekday_sun0)
    end_of_week = start_of_week + timedelta(days=6)

    if not payload.steps:
        lines.append("No step-level changes were provided.")
    else:
        lines.append("Current step status:")
        for step in payload.steps:
            status_parts: list[str] = []
            if step.in_progress:
                status_parts.append("In progress")
            if step.completed:
                status_parts.append("Completed")
            if not status_parts:
                status_parts.append("Not started")

            status_str = ", ".join(status_parts)
            due_str = f" (Due: {step.due_date})" if step.due_date else ""

            extra_tag = ""
            # Add textual tags for due date when NOT completed.
            if not step.completed and step.due_date:
                try:
                    due_date_obj = date.fromisoformat(step.due_date)
                except ValueError:
                    due_date_obj = None

                if due_date_obj is not None:
                    is_overdue = due_date_obj < today
                    is_this_week = (
                        not is_overdue
                        and start_of_week <= due_date_obj <= end_of_week
                        and due_date_obj >= today
                    )
                    if is_overdue:
                        extra_tag = " - Past due date"
                    elif is_this_week:
                        extra_tag = " - Due this week"

            lines.append(
                f"- {step.step_label}: {status_str}{due_str}{extra_tag}"
            )

    lines.append("")
    lines.append(
        "You received this email because this address is listed as a notification recipient "
        "for this scholarship in Scholarship Planner."
    )
    lines.append("")
    lines.append(
        f"Great job, {first_name}. Keep making progress.... - Best, Scholarship Planner team"
    )

    return "\n".join(lines)


def _build_email_html_body(
    payload: StepProgressNotificationPayload, user: UserInDB
) -> str:
    """
    HTML body that renders the step progress in a table, mirroring the Track my Progress UI.
    """
    lines: list[str] = []

    lines.append("<html>")
    lines.append(
        "<body style=\"font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-size: 14px; color: #0f172a; line-height: 1.5;\">"
    )

    # Same greeting as text version, HTML formatted.
    first_name_source = getattr(user, "first_name", None) or user.email.split("@")[0]
    first_name = (
        first_name_source.split()[0].strip().title()
        if first_name_source
        else "Student"
    )

    # Formal greeting and introduction, with comfortable spacing.
    lines.append(
        f"<p style=\"margin:0 0 8px 0;\">Hello, <strong>{first_name}</strong>,</p>"
    )
    lines.append(
        f"<p style=\"margin:0 0 16px 0;\">Here is your progress update for the scholarship "
        f"<strong>{payload.scholarship_short_name}</strong>.</p>"
    )

    if not payload.steps:
        lines.append("<p>No step-level changes were provided.</p>")
    else:
        lines.append("<p style=\"margin:0 0 8px 0;\">Current step status:</p>")
        lines.append(
            "<table style=\"border-collapse: collapse; width: 100%; max-width: 720px;\">"
        )
        # Header row
        lines.append(
            "<thead>"
            "<tr>"
            "<th style=\"border:1px solid #cbd5f5; background:#0f172a; color:#e5e7eb; padding:6px 8px; text-align:left;\">Step</th>"
            "<th style=\"border:1px solid #cbd5f5; background:#0f172a; color:#e5e7eb; padding:6px 8px; text-align:left;\">Status</th>"
            "<th style=\"border:1px solid #cbd5f5; background:#0f172a; color:#e5e7eb; padding:6px 8px; text-align:left;\">Due date</th>"
            "</tr>"
            "</thead>"
        )
        lines.append("<tbody>")

        # Compute current week window (Sunday–Saturday) in server-local date space.
        today = date.today()
        # Python weekday(): Monday=0..Sunday=6; we want Sunday=0..Saturday=6
        weekday_sun0 = (today.weekday() + 1) % 7
        start_of_week = today - timedelta(days=weekday_sun0)
        end_of_week = start_of_week + timedelta(days=6)

        for step in payload.steps:
            status_parts: list[str] = []
            if step.in_progress:
                status_parts.append("In progress")
            if step.completed:
                status_parts.append("Completed")
            if not status_parts:
                status_parts.append("Not started")
            status_str = ", ".join(status_parts)
            due_str = step.due_date or "—"

            # Determine cell highlight color and textual tag based on due date when NOT completed:
            bg_color: str | None = None
            text_color: str | None = None
            extra_suffix = ""

            if not step.completed and step.due_date:
                try:
                    due_date_obj = date.fromisoformat(step.due_date)
                except ValueError:
                    due_date_obj = None

                if due_date_obj is not None:
                    is_overdue = due_date_obj < today
                    is_this_week = (
                        not is_overdue
                        and start_of_week <= due_date_obj <= end_of_week
                        and due_date_obj >= today
                    )
                    if is_overdue:
                        # Red background, light text.
                        bg_color = "#7f1d1d"
                        text_color = "#fee2e2"
                        extra_suffix = " \u2013 Past due date"
                    elif is_this_week:
                        # Amber background, dark text.
                        bg_color = "#facc15"
                        text_color = "#1f2937"
                        extra_suffix = " \u2013 Due this week"

            display_status = f"{status_str}{extra_suffix}"

            base_cell_style = "border:1px solid #cbd5f5; padding:6px 8px;"
            if bg_color and text_color:
                cell_style = (
                    f"{base_cell_style} background:{bg_color}; color:{text_color};"
                )
            else:
                cell_style = base_cell_style

            lines.append(
                "<tr>"
                f"<td style=\"{cell_style}\">{step.step_label}</td>"
                f"<td style=\"{cell_style} white-space:nowrap;\">{display_status}</td>"
                f"<td style=\"{cell_style} white-space:nowrap;\">{due_str}</td>"
                "</tr>"
            )
        lines.append("</tbody>")
        lines.append("</table>")

    lines.append(
        "<p style=\"margin:20px 0 4px 0; font-size:12px; color:#64748b;\">"
        "You received this email because this address is listed as a notification recipient "
        "for this scholarship in Scholarship Planner."
        "</p>"
    )
    lines.append(
        f"<p style=\"margin:8px 0 0 0; font-size:13px; color:#0f172a;\">"
        f"Great job, <strong>{first_name}</strong>. Keep making progress.... - Best, Scholarship Planner team"
        "</p>"
    )

    lines.append("</body>")
    lines.append("</html>")

    return "\n".join(lines)


@router.post(
    "/step-progress",
    status_code=status.HTTP_202_ACCEPTED,
    summary="Send step progress email notifications",
)
async def send_step_progress_notifications(
    payload: StepProgressNotificationPayload,
    current_user: UserInDB = Depends(get_current_user),
) -> dict:
    """
    Send an email to all notification emails for the provided scholarship step
    progress payload.

    The frontend should call this when the user saves progress in the
    "Track my Progress" pane. The backend will:

    - Build a concise email subject and body.
    - Send a single email to all addresses listed in `notification_emails`.
    """
    if not payload.notification_emails:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="At least one notification email is required.",
        )

    subject = _build_email_subject(payload)
    text_body = _build_email_body(payload, current_user)
    html_body = _build_email_html_body(payload, current_user)

    await send_email(
        recipients=_dedupe_emails(payload.notification_emails),
        subject=subject,
        body=text_body,
        html_body=html_body,
    )

    return {"success": True}


@router.post(
    "/daily-digest",
    status_code=status.HTTP_202_ACCEPTED,
    summary="Send daily progress digest emails for all tracked scholarships for the current user",
)
async def send_daily_progress_digest(
    current_user: UserInDB = Depends(get_current_user),
) -> dict:
    """
    Send a daily progress digest email for each scholarship the current user has
    planned in Road to Success.

    For each scholarship that has roadmap tasks and at least one notification
    email configured in the Google Calendar connection (persisted on roadmap
    tasks), this endpoint:

    - Loads all roadmap tasks for the user.
    - Groups them by scholarship.
    - For each scholarship, loads step-tracker entries if they exist.
      - If tracker entries exist, uses them as the source of truth for step
        status and due dates.
      - If no tracker entries exist, falls back to roadmap tasks and marks all
        steps as "Not started".
    - Sends an email *per scholarship* to all notification emails configured
      for that scholarship, using the same table layout and highlighting rules
      as the step-progress notifications.

    This endpoint is designed to be invoked by a scheduled job (e.g., Render
    Cron) at a fixed time each day (such as 19:30 in the desired timezone).
    """
    user_id = current_user.id
    all_tasks = await list_tasks_for_user(user_id)
    if not all_tasks:
        return {"success": True, "sent": 0}

    # Group roadmap tasks by scholarship_id
    from app.schemas.roadmap import RoadmapTaskInDB  # local import to avoid circulars

    tasks_by_scholarship: dict[str, list[RoadmapTaskInDB]] = {}
    for task in all_tasks:
        tasks_by_scholarship.setdefault(task.scholarship_id, []).append(task)

    sent_count = 0

    for scholarship_id, tasks_for_scholarship in tasks_by_scholarship.items():
        # Aggregate notification emails from all roadmap tasks for this scholarship.
        email_set: set[str] = set()
        for t in tasks_for_scholarship:
            if not t.notification_emails:
                continue
            for addr in t.notification_emails:
                if addr and addr.strip():
                    email_set.add(addr.strip())

        if not email_set:
            # No notification emails configured for this scholarship; skip it.
            continue

        # Load step-tracker entries for this scholarship, if any.
        tracker_entries = await list_entries_for_user_and_scholarship(
            user_id=user_id,
            scholarship_id=scholarship_id,
        )

        step_summaries: list[StepSummary] = []

        if tracker_entries:
            # Build step summaries from tracker data.
            for entry in tracker_entries:
                due_str: str | None = None
                if entry.due_date:
                    # Handle both date and datetime transparently.
                    try:
                        due_str = entry.due_date.isoformat()[:10]  # type: ignore[union-attr]
                    except AttributeError:
                        due_str = str(entry.due_date)[:10]

                step_summaries.append(
                    StepSummary(
                        step_label=entry.step_label,
                        in_progress=entry.in_progress,
                        completed=entry.completed,
                        due_date=due_str,
                    )
                )
        else:
            # No tracker entries yet; derive steps from roadmap tasks and mark all
            # as "Not started".
            for t in tasks_for_scholarship:
                due_str: str | None = None
                if t.date:
                    try:
                        due_str = t.date.isoformat()[:10]  # type: ignore[union-attr]
                    except AttributeError:
                        due_str = str(t.date)[:10]
                step_summaries.append(
                    StepSummary(
                        step_label=t.step_label,
                        in_progress=False,
                        completed=False,
                        due_date=due_str,
                    )
                )

        if not step_summaries:
            continue

        payload = StepProgressNotificationPayload(
            scholarship_id=scholarship_id,
            scholarship_short_name=tasks_for_scholarship[0].scholarship_short_name,
            notification_emails=list(email_set),
            steps=step_summaries,
        )

        subject = _build_email_subject(payload)
        text_body = _build_email_body(payload, current_user)
        html_body = _build_email_html_body(payload, current_user)

        await send_email(
            recipients=_dedupe_emails(payload.notification_emails),
            subject=subject,
            body=text_body,
            html_body=html_body,
        )
        sent_count += 1

    return {"success": True, "sent": sent_count}


def _dedupe_emails(emails: Sequence[EmailStr]) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for e in emails:
        norm = e.strip().lower()
        if not norm or norm in seen:
            continue
        seen.add(norm)
        out.append(e)
    return out