import os
import secrets
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Tuple

from dotenv import load_dotenv
from fastapi import APIRouter, Cookie, Depends, HTTPException, Response, status
from passlib.context import CryptContext
from requests import RequestException
from sqlalchemy.orm import Session

from backend.db.session import get_session
from backend.db.models import ProfessorValidation, Role, User, UserRole, UserSession
from backend.app.role_validation.professor_sync import sync_professor_table
from backend.app.models import (
    LoginRequest,
    LoginResponse,
    MeResponse,
    UserCreate,
    UserOut,
)

_ENV_PATH = Path(__file__).resolve().parents[2] / ".env"
if _ENV_PATH.exists():
    load_dotenv(_ENV_PATH)

SESSION_TTL_SECONDS = int(os.getenv("SESSION_TTL", "7200"))
SESSION_COOKIE_NAME = os.getenv("SESSION_COOKIE_NAME", "session_id")
SESSION_COOKIE_SECURE = os.getenv("SESSION_COOKIE_SECURE", "true").lower() == "true"
SESSION_COOKIE_SAMESITE = os.getenv("SESSION_COOKIE_SAMESITE", "strict")

router = APIRouter()

_pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def hash_password(raw: str) -> str:
    return _pwd_context.hash(raw)


def verify_password(raw: str, hashed: str) -> bool:
    return _pwd_context.verify(raw, hashed)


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
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Session ungueltig.")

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
    role_name = "student" if email.endswith("@stud.hs-bochum.de") else "faculty"
    role = db.query(Role).filter(Role.name == role_name).first()
    if not role:
        raise HTTPException(
            status.HTTP_500_INTERNAL_SERVER_ERROR,
            f"Default-Rolle '{role_name}' nicht gefunden. Bitte Rollen-Tabelle pruefen.",
        )
    return role


@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def register_user(payload: UserCreate, db: Session = Depends(get_session)):
    existing = db.query(User).filter(User.email == payload.email).first()
    if existing:
        raise HTTPException(status.HTTP_409_CONFLICT, "E-Mail ist bereits registriert.")

    is_professor_email = payload.email.endswith("@hs-bochum.de")
    if is_professor_email:
        try:
            sync_professor_table(db)
        except RequestException as exc:
            raise HTTPException(
                status.HTTP_503_SERVICE_UNAVAILABLE,
                f"Professorenliste konnte nicht geladen werden ({exc.__class__.__name__}). Bitte spaeter erneut versuchen.",
            )
        except RuntimeError as exc:
            raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(exc))

        prof_entry = db.query(ProfessorValidation).filter(ProfessorValidation.email == payload.email).first()
        if not prof_entry:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                "E-Mail-Adresse gehoert laut Hochschuladressbuch zu keinem Professor. Registrierung abgebrochen.",
            )

    user = User(
        email=payload.email,
        hashed_password=hash_password(payload.password),
        first_name=payload.first_name,
        last_name=payload.last_name,
    )
    db.add(user)
    db.flush()

    default_role = get_default_role(payload.email, db)
    db.add(UserRole(user_id=user.id, role_id=default_role.id))
    db.commit()
    db.refresh(user)
    return UserOut.from_orm_user(user)


@router.post("/login", response_model=LoginResponse)
def login(payload: LoginRequest, response: Response, db: Session = Depends(get_session)):
    user = db.query(User).filter(User.email == payload.email).first()
    if not user or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "E-Mail oder Passwort ist falsch.")

    session_entry = create_session(db, user.id)
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=session_entry.id,
        httponly=True,
        secure=SESSION_COOKIE_SECURE,
        samesite=SESSION_COOKIE_SAMESITE,
        max_age=SESSION_TTL_SECONDS,
        expires=session_entry.expires_at,
        path="/",
    )
    return LoginResponse(id=user.id, email=user.email, roles=[role.name for role in user.roles])


@router.get("/me", response_model=MeResponse)
def auth_me(session_info: Tuple[str, User] = Depends(require_session)):
    _, user = session_info
    return MeResponse(id=user.id, email=user.email, roles=[role.name for role in user.roles])


@router.post("/logout")
def logout(
    response: Response,
    session_info: Tuple[str, User] = Depends(require_session),
    db: Session = Depends(get_session),
):
    session_id, _ = session_info
    session_row = db.query(UserSession).filter(UserSession.id == session_id).first()
    if session_row:
        db.delete(session_row)
        db.commit()

    response.delete_cookie(
        key=SESSION_COOKIE_NAME,
        path="/",
        httponly=True,
        secure=SESSION_COOKIE_SECURE,
        samesite=SESSION_COOKIE_SAMESITE,
    )
    return {"success": True}

