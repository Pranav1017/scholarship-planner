import asyncio
import logging
import os
import smtplib
import ssl
from email.message import EmailMessage
from typing import Sequence

from dotenv import load_dotenv

# Ensure environment variables from .env are loaded before we read them.
load_dotenv()

logger = logging.getLogger(__name__)

EMAIL_FROM = os.getenv("EMAIL_FROM") or "no-reply@scholarship-planner.local"
SMTP_HOST = os.getenv("SMTP_HOST")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USERNAME = os.getenv("SMTP_USERNAME")
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD")


def _build_message(
    subject: str,
    body: str,
    recipients: Sequence[str],
    html_body: str | None = None,
) -> EmailMessage:
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = EMAIL_FROM
    msg["To"] = ", ".join(recipients)

    # Always include a plain-text body as the base part.
    msg.set_content(body)

    # Optionally add an HTML alternative (for rich clients) when provided.
    if html_body:
        msg.add_alternative(html_body, subtype="html")

    return msg


def _send_sync_message(msg: EmailMessage) -> None:
    if not SMTP_HOST or not SMTP_USERNAME or not SMTP_PASSWORD:
        logger.warning(
            "SMTP configuration missing (SMTP_HOST/SMTP_USERNAME/SMTP_PASSWORD); "
            "skipping email send."
        )
        return

    context = ssl.create_default_context()
    with smtplib.SMTP(SMTP_HOST, SMTP_PORT) as server:
        try:
            server.starttls(context=context)
        except Exception:
            # Some providers may not support STARTTLS; log but attempt send anyway.
            logger.debug("STARTTLS not available or failed; attempting plain SMTP send")
        server.login(SMTP_USERNAME, SMTP_PASSWORD)
        server.send_message(msg)


async def send_email(
    recipients: Sequence[str],
    subject: str,
    body: str,
    html_body: str | None = None,
) -> None:
    """
    Send an email to the given recipients using the configured SMTP settings.

    Always includes a plain-text body, and when `html_body` is provided, also
    attaches it as an HTML alternative so capable clients can render a rich view
    (e.g., a table mirroring the Track my Progress UI).
    """
    clean_recipients = [r.strip() for r in recipients if r and r.strip()]
    if not clean_recipients:
        return

    msg = _build_message(
        subject=subject,
        body=body,
        recipients=clean_recipients,
        html_body=html_body,
    )

    loop = asyncio.get_running_loop()
    await loop.run_in_executor(None, _send_sync_message, msg)