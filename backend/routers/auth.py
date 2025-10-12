from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session
from requests import RequestException

from ..config import SESSION_COOKIE_NAME, SESSION_COOKIE_SAMESITE, SESSION_COOKIE_SECURE, SESSION_TTL_SECONDS
from ..database import get_session
from ..models import ProfessorValidation, User, UserRole, UserSession
from ..schemas import LoginRequest, LoginResponse, MeResponse, UserCreate, UserOut
from ..security import (
    create_session,
    get_default_role,
    hash_password,
    require_session,
    verify_password,
)
from ..professor_sync import sync_professor_table

router = APIRouter(prefix="/auth", tags=["auth"])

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
                f"Professorenliste konnte nicht geladen werden ({exc.__class__.__name__}). Bitte später erneut versuchen.",
            )
        except RuntimeError as exc:
            raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(exc))

        prof_entry = db.query(ProfessorValidation).filter(ProfessorValidation.email == payload.email).first()
        if not prof_entry:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                "E-Mail-Adresse gehört laut Hochschuladressbuch zu keinem Professor. Registrierung abgebrochen.",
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
def auth_me(session_info = Depends(require_session)):
    _, user = session_info
    return MeResponse(id=user.id, email=user.email, roles=[role.name for role in user.roles])

@router.post("/logout")
def logout(response: Response, session_info = Depends(require_session), db: Session = Depends(get_session)):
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
