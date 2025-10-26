import os
import secrets
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv
from sqlalchemy.orm import Session

from backend.db.models import PasswordResetToken, User

_ENV_PATH = Path(__file__).resolve().parents[2] / ".env"
if _ENV_PATH.exists():
    load_dotenv(_ENV_PATH)

PASSWORD_RESET_TTL_SECONDS = int(os.getenv("PASSWORD_RESET_TTL", "1800"))
PASSWORD_RESET_COOLDOWN_SECONDS = int(os.getenv("PASSWORD_RESET_COOLDOWN_SECONDS", "300"))
PASSWORD_RESET_MAX_ROWS = int(os.getenv("PASSWORD_RESET_MAX_ROWS", "100"))


def _now() -> datetime:
    return datetime.now(timezone.utc)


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
