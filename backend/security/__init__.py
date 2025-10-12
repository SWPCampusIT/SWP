import secrets
from datetime import datetime, timedelta, timezone
from typing import Tuple

from fastapi import Depends, HTTPException, status, Cookie
from passlib.context import CryptContext
from sqlalchemy.orm import Session

from ..config import SESSION_COOKIE_NAME, SESSION_COOKIE_SAMESITE, SESSION_COOKIE_SECURE, SESSION_TTL_SECONDS
from ..database import get_session
from ..models import Role, User, UserSession

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

def hash_password(password: str) -> str:
    return pwd_context.hash(password)

def verify_password(password: str, hashed_password: str) -> bool:
    return pwd_context.verify(password, hashed_password)

def create_session(db: Session, user_id: int) -> UserSession:
    now = datetime.now(timezone.utc)
    session = UserSession(
        id=secrets.token_urlsafe(64),
        user_id=user_id,
        expires_at=now + timedelta(seconds=SESSION_TTL_SECONDS),
        last_seen=now,
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return session

def require_session(
    session_id: str | None = Cookie(default=None, alias=SESSION_COOKIE_NAME),
    db: Session = Depends(get_session),
) -> Tuple[str, User]:
    if not session_id:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Nicht eingeloggt.")
    session_row = db.query(UserSession).filter(UserSession.id == session_id).first()
    if not session_row:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Session ungültig.")

    now = datetime.now(timezone.utc)
    if session_row.expires_at <= now:
        db.delete(session_row)
        db.commit()
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Session abgelaufen.")

    user = db.query(User).filter(User.id == session_row.user_id).first()
    if not user:
        db.delete(session_row)
        db.commit()
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Nutzer existiert nicht mehr.")

    session_row.last_seen = now
    db.commit()
    return session_row.id, user

def get_default_role(email: str, db: Session) -> Role:
    name = "student" if email.endswith("@stud.hs-bochum.de") else "faculty"
    role = db.query(Role).filter(Role.name == name).first()
    if not role:
        raise HTTPException(
            status.HTTP_500_INTERNAL_SERVER_ERROR,
            f"Default-Rolle '{name}' nicht gefunden. Bitte roles-Tabelle prüfen.",
        )
    return role
