import os
import secrets
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv
from sqlalchemy.orm import Session

from backend.db.models import EmailVerification, User

_ENV_PATH = Path(__file__).resolve().parents[2] / ".env"
if _ENV_PATH.exists():
    load_dotenv(_ENV_PATH)

EMAIL_CONFIRMATION_TTL_SECONDS = int(os.getenv("EMAIL_CONFIRMATION_TTL", "3600"))
EMAIL_CONFIRMATION_RESEND_COOLDOWN_SECONDS = int(os.getenv("EMAIL_CONFIRMATION_RESEND_COOLDOWN_SECONDS", "120"))


def _now() -> datetime:
    return datetime.now(timezone.utc)


def is_email_confirmation_required() -> bool:
    return os.getenv("EMAIL_CONFIRMATION_REQUIRED", "true").lower() == "true"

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
