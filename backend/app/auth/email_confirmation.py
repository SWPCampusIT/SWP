import os
import secrets
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv
from fastapi import BackgroundTasks
from sqlalchemy.orm import Session

from backend.db.models import EmailVerification, User
from backend.app.constants import EMAIL_SENDER_NAME
from backend.app.email.sender import send_email

_ENV_PATH = Path(__file__).resolve().parents[2] / ".env"
if _ENV_PATH.exists():
    load_dotenv(_ENV_PATH)

EMAIL_CONFIRMATION_TTL_SECONDS = int(os.getenv("EMAIL_CONFIRMATION_TTL", "3600"))
EMAIL_CONFIRMATION_RESEND_COOLDOWN_SECONDS = int(os.getenv("EMAIL_CONFIRMATION_RESEND_COOLDOWN_SECONDS", "120"))
EMAIL_CONFIRMATION_URL = os.getenv("EMAIL_CONFIRMATION_URL", "http://localhost:3000/confirm-email")


def _now() -> datetime:
    return datetime.now(timezone.utc)


def is_email_confirmation_required() -> bool:
    return os.getenv("EMAIL_CONFIRMATION_REQUIRED", "true").lower() == "true"


def build_confirmation_link(token: str) -> str:
    separator = "&" if "?" in EMAIL_CONFIRMATION_URL else "?"
    return f"{EMAIL_CONFIRMATION_URL}{separator}token={token}"


def _compose_confirmation_email(user: User, verification: EmailVerification) -> tuple[str, str, str]:
    confirm_link = build_confirmation_link(verification.token)
    subject = "Bitte bestaetige deine E-Mail-Adresse"

    text_body = (
        f"Hallo {user.first_name or 'CampusSpace-Nutzer'},\n\n"
        f"bitte bestaetige deine E-Mail-Adresse fuer CampusSpace, indem du auf folgenden Link klickst:\n"
        f"{confirm_link}\n\n"
        "Solltest du dich nicht registriert haben, kannst du diese Nachricht ignorieren.\n\n"
        f"Viele Gruesse\n{EMAIL_SENDER_NAME}"
    )
    html_body = f"""
        <p>Hallo {user.first_name or 'CampusSpace-Nutzer'},</p>
        <p>bitte bestaetige deine E-Mail-Adresse, indem du auf folgenden Link klickst:</p>
        <p><a href="{confirm_link}" target="_blank">E-Mail jetzt bestaetigen</a></p>
        <p>Falls du dich nicht registriert hast, kannst du diese Nachricht ignorieren.</p>
        <p>Viele Gruesse<br>{EMAIL_SENDER_NAME}</p>
    """.strip()

    return subject, text_body, html_body


def queue_confirmation_email(
    background_tasks: BackgroundTasks, 
    user: User, 
    verification: EmailVerification
) -> None:
    subject, text_body, html_body = _compose_confirmation_email(user, verification)
    
    background_tasks.add_task(
        send_email,
        subject=subject,
        to_address=user.email,
        html_body=html_body,
        text_body=text_body,
    )


def send_confirmation_email_sync(user: User, verification: EmailVerification) -> None:
    """
    Sendet die Bestätigungsmail synchron (ohne BackgroundTasks).
    Nützlich, wenn danach eine Exception geworfen wird, die BackgroundTasks verhindern würde.
    """
    subject, text_body, html_body = _compose_confirmation_email(user, verification)
    send_email(
        subject=subject,
        to_address=user.email,
        html_body=html_body,
        text_body=text_body,
    )


#Token-Erzeugung fuer die Mail Bestaetigung
def create_email_verification(db: Session, user: User) -> EmailVerification:
    """Creates a fresh verification token for the given user and returns it."""
    token = secrets.token_urlsafe(48)
    expires_at = _now() + timedelta(seconds=EMAIL_CONFIRMATION_TTL_SECONDS)

    verification = EmailVerification(
        user_id=user.id,
        token=token,
        expires_at=expires_at,
    )
    db.add(verification)
    db.commit()
    db.refresh(verification)
    return verification


#Neuer Bestaetigungs-Token wenn angefordert, juengster Token des Users wird geloescht
def replace_email_verification(db: Session, user: User) -> EmailVerification:
    """Invalidates existing tokens if allowed and issues a new one for the user."""
    latest_open_token = (
        db.query(EmailVerification)
        .filter(
            EmailVerification.user_id == user.id,
            EmailVerification.consumed_at.is_(None),
        )
        .order_by(EmailVerification.created_at.desc())
        .first()
    )

    if latest_open_token:
        elapsed = (_now() - latest_open_token.created_at).total_seconds()
        if elapsed < EMAIL_CONFIRMATION_RESEND_COOLDOWN_SECONDS:
            remaining = int(EMAIL_CONFIRMATION_RESEND_COOLDOWN_SECONDS - elapsed)
            raise RuntimeError(f"Bitte warte {remaining} Sekunden, bevor du den Link erneut anforderst.")

    db.query(EmailVerification).filter(
        EmailVerification.user_id == user.id,
        EmailVerification.consumed_at.is_(None),
    ).delete(synchronize_session=False)
    db.commit()
    return create_email_verification(db, user)


#E-Mail Bestaetigung => Token wird geloescht
def consume_email_verification(db: Session, token: str) -> Optional[User]:
    """Marks the token as used and activates the associated user."""
    verification = (
        db.query(EmailVerification)
        .filter(EmailVerification.token == token)
        .first()
    )
    if not verification:
        return None

    if verification.consumed_at is not None:
        return None

    if verification.expires_at <= _now():
        db.delete(verification)
        db.commit()
        return None

    user = db.query(User).filter(User.id == verification.user_id).first()
    if not user:
        db.delete(verification)
        db.commit()
        return None

    verification.consumed_at = _now()
    user.is_active = True
    user.failed_login_attempts = 0
    db.delete(verification)
    db.commit()
    return user
