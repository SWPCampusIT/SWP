import logging
import os
import smtplib
from email.message import EmailMessage
from typing import Optional

logger = logging.getLogger(__name__)

SMTP_HOST = os.getenv("SMTP_HOST")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USER = os.getenv("SMTP_USER")
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD")
SMTP_FROM = os.getenv("SMTP_FROM")
SMTP_USE_TLS = os.getenv("SMTP_USE_TLS", "true").lower() == "true"


def send_email(
    *,
    subject: str,
    to_address: str,
    html_body: str,
    text_body: Optional[str] = None,
) -> bool:
    """Send an email via configured SMTP server. Returns True on success."""
    if not SMTP_HOST or not SMTP_FROM:
        logger.warning("SMTP configuration incomplete. Mail not sent.")
        return False

    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = SMTP_FROM
    message["To"] = to_address

    if text_body:
        message.set_content(text_body)
    else:
        message.set_content("Diese Nachricht enthaelt HTML-Inhalt. Bitte HTML-Anzeige aktivieren.")

    message.add_alternative(html_body, subtype="html")

    try:
        with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=10) as server:
            if SMTP_USE_TLS:
                server.starttls()
            if SMTP_USER:
                server.login(SMTP_USER, SMTP_PASSWORD or "")
            server.send_message(message)
        return True
    except Exception:
        logger.exception("Fehler beim Versand der E-Mail an %s", to_address)
        return False
