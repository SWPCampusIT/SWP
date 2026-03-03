import os
import secrets
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv
from fastapi import BackgroundTasks
from sqlalchemy.orm import Session

from backend.db.models import PasswordResetToken, User
from backend.app.constants import EMAIL_SENDER_NAME
from backend.app.email.sender import send_email

_ENV_PATH = Path(__file__).resolve().parents[2] / ".env"
if _ENV_PATH.exists():
    load_dotenv(_ENV_PATH)

PASSWORD_RESET_TTL_SECONDS = int(os.getenv("PASSWORD_RESET_TTL", "1800"))
PASSWORD_RESET_COOLDOWN_SECONDS = int(os.getenv("PASSWORD_RESET_COOLDOWN_SECONDS", "300"))
PASSWORD_RESET_MAX_ROWS = int(os.getenv("PASSWORD_RESET_MAX_ROWS", "100"))
PASSWORD_RESET_URL = os.getenv("PASSWORD_RESET_URL", "http://localhost:3000/reset-password")


def _now() -> datetime:
    return datetime.now(timezone.utc)


def build_password_reset_link(token: str) -> str:
    separator = "&" if "?" in PASSWORD_RESET_URL else "?"
    return f"{PASSWORD_RESET_URL}{separator}token={token}"


def queue_password_reset_email(
    background_tasks: BackgroundTasks,
    user: User,
    token: PasswordResetToken,
) -> None:
    reset_link = build_password_reset_link(token.token)
    subject = "Passwort zuruecksetzen"

    text_body = (
        f"Hallo {user.first_name or 'CampusSpace-Nutzer'},\n\n"
        f"du hast eine Zuruecksetzung deines Passworts angefordert. Nutze den folgenden Link, um ein neues Passwort festzulegen:\n"
        f"{reset_link}\n\n"
        "Falls du diese Anfrage nicht gestellt hast, kannst du diese Nachricht ignorieren.\n\n"
        f"Viele Gruesse\n{EMAIL_SENDER_NAME}"
    )

    html_body = f"""
        <p>Hallo {user.first_name or 'CampusSpace-Nutzer'},</p>
        <p>du hast eine Zuruecksetzung deines Passworts angefordert. Klicke auf den folgenden Link, um ein neues Passwort festzulegen:</p>
        <p><a href="{reset_link}" target="_blank">Passwort jetzt zuruecksetzen</a></p>
        <p>Falls du diese Anfrage nicht gestellt hast, kannst du diese Nachricht ignorieren.</p>
        <p>Viele Gruesse<br>{EMAIL_SENDER_NAME}</p>
    """.strip()

    background_tasks.add_task(
        send_email,
        subject=subject,
        to_address=user.email,
        html_body=html_body,
        text_body=text_body,
    )


def invalidate_open_tokens(db: Session, user_id: int) -> None:
    db.query(PasswordResetToken).filter(
        PasswordResetToken.user_id == user_id,
    ).delete(synchronize_session=False)
    db.commit()


#Tabelle: password_reset_tokens > 100 => trim to 0
def trim_consumed_tokens(db: Session, keep: int = PASSWORD_RESET_MAX_ROWS) -> None:
    #alle verbrauchten tokens werden ermittelt
    consumed = (
        db.query(PasswordResetToken)
        .filter(PasswordResetToken.consumed_at.isnot(None))
        .order_by(PasswordResetToken.consumed_at.asc())
        .all()
    )
    #wenn > 100 => alle consumed Tokens werden geloescht
    excess = len(consumed) - keep
    if excess > 0:
        for row in consumed[:excess]:
            db.delete(row)
        db.commit()


def create_reset_token(db: Session, user: User) -> PasswordResetToken:
    latest_token = (
        db.query(PasswordResetToken)
        .filter(PasswordResetToken.user_id == user.id)
        .order_by(PasswordResetToken.created_at.desc())
        .first()
    )

    if latest_token:
        elapsed = (_now() - latest_token.created_at).total_seconds()
        if elapsed < PASSWORD_RESET_COOLDOWN_SECONDS:
            remaining = int(PASSWORD_RESET_COOLDOWN_SECONDS - elapsed)
            raise RuntimeError(
                f"Bitte warte {remaining} Sekunden, bevor du erneut eine Zuruecksetzung anforderst."
            )

    invalidate_open_tokens(db, user.id)
    trim_consumed_tokens(db)

    token = secrets.token_urlsafe(48)
    expires_at = _now() + timedelta(seconds=PASSWORD_RESET_TTL_SECONDS)
    row = PasswordResetToken(user_id=user.id, token=token, expires_at=expires_at)
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def consume_reset_token(db: Session, token: str) -> Optional[PasswordResetToken]:
    row = (
        db.query(PasswordResetToken)
        .filter(PasswordResetToken.token == token)
        .first()
    )
    if not row:
        return None

    now = _now()
    if row.consumed_at is not None or row.expires_at <= now:
        db.delete(row)
        db.commit()
        return None

    row.consumed_at = now
    db.commit()
    db.refresh(row)
    return row
