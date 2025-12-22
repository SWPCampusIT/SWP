import os
import re
import secrets
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Tuple

from dotenv import load_dotenv
from fastapi import APIRouter, BackgroundTasks, Cookie, Depends, HTTPException, Response, status
from passlib.context import CryptContext
from requests import RequestException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.db.session import get_session
from backend.db.models import PasswordResetToken, EmailVerification, ProfessorValidation, Role, User, UserRole, UserSession
from backend.app.role_validation.professor_sync import sync_professor_table
from backend.app.models import (
    LoginRequest,
    LoginResponse,
    MeResponse,
    ResendConfirmationRequest,
    ForgotPasswordRequest,
    ResetPasswordRequest,
    UserCreate,
    UserOut,
)
from backend.app.auth.email_confirmation import (
    consume_email_verification,
    create_email_verification,
    is_email_confirmation_required,
    replace_email_verification,
)
from backend.app.email.sender import send_email

from backend.app.auth.password_reset import (
    create_reset_token,
    invalidate_open_tokens,
    consume_reset_token,
)

_ENV_PATH = Path(__file__).resolve().parents[2] / ".env"
if _ENV_PATH.exists():
    load_dotenv(_ENV_PATH)

SESSION_TTL_SECONDS = int(os.getenv("SESSION_TTL", "7200"))
SESSION_COOKIE_NAME = os.getenv("SESSION_COOKIE_NAME", "session_id")
SESSION_COOKIE_SECURE = os.getenv("SESSION_COOKIE_SECURE", "true").lower() == "true"
SESSION_COOKIE_SAMESITE = os.getenv("SESSION_COOKIE_SAMESITE", "strict")
EMAIL_CONFIRMATION_URL = os.getenv("EMAIL_CONFIRMATION_URL", "http://localhost:3000/confirm-email")
EMAIL_SENDER_NAME = os.getenv("EMAIL_SENDER_NAME", "CampusSpace Team")
PASSWORD_RESET_URL = os.getenv("PASSWORD_RESET_URL", "http://localhost:3000/reset-password")

MAX_FAILED_LOGIN_ATTEMPTS = int(os.getenv("MAX_FAILED_LOGIN_ATTEMPTS", "5"))

router = APIRouter()

_pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

def hash_password(raw: str) -> str:
    return _pwd_context.hash(raw)


def verify_password(raw: str, hashed: str) -> bool:
    return _pwd_context.verify(raw, hashed)


def consume_active_sessions(db: Session, user_id: int) -> int:
    deleted = 0
    existing_sessions = db.query(UserSession).filter(UserSession.user_id == user_id).all()
    for session in existing_sessions:
        db.delete(session)
        deleted += 1

    if deleted:
        db.commit()
    return deleted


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
    #Falls User Funktionalitaeten nutzen moechte, die eine Session erfordern
    if not session_id:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Nicht eingeloggt.")

    #Ungueltige Session
    session_row = db.query(UserSession).filter(UserSession.id == session_id).first()
    if not session_row:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Session ungueltig.")

    #Session abgelaufen?
    now = datetime.now(timezone.utc)
    if session_row.expires_at <= now:
        db.delete(session_row)
        db.commit()
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Session abgelaufen.")

    user = db.query(User).filter(User.id == session_row.user_id).first()
    #Pruefung => User vorahanden?
    if not user:
        db.delete(session_row)
        db.commit()
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Nutzer existiert nicht mehr.")
    
    #Pruefung => User gebannt?
    if user.is_banned:
        consume_active_sessions(db, user.id)
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "Dein Konto wurde deaktiviert. Bitte kontaktiere die Verwaltung.",
        )

    # Neuen Zeitstempel setzen und TTL neu starten (gleitender Timeout)
    session_row.expires_at = now + timedelta(seconds=SESSION_TTL_SECONDS)
    session_row.last_seen = now
    db.commit()
    return session_row.id, user

# Funktionalitäten die nicht zwingend eine Session benötigen.
# Wird genutzt um z.B. den Wochenplaner und die Buchungen anzuzeigen, falls User eingeloggt => siehe rooms route: @router.get("/{code}"

def optional_session(
    session_id: str | None = Cookie(default=None, alias=SESSION_COOKIE_NAME),
    db: Session = Depends(get_session),
) -> Tuple[str, User] | None:
    if not session_id:
        return None
    session_row = db.query(UserSession).filter(UserSession.id == session_id).first()
    if not session_row:
        return None
    # Wenn abgelaufen: keine Fehlermeldung, kein Delete, nur als nicht angemeldet behandeln.
    if session_row.expires_at <= datetime.now(timezone.utc):
        return None
    return require_session(session_id=session_id, db=db)


def get_default_role(email: str, db: Session, prof_entry: ProfessorValidation | None = None) -> Role:
    if email.endswith("@stud.hs-bochum.de"):
        return _get_or_create_role(db, "student", "Studierendenrechte")

    if email.endswith("@hs-bochum.de"):
        role_name = "prof" if prof_entry and _is_professor_title(prof_entry.title) else "faculty"
        description = "Professorenrechte" if role_name == "prof" else "Dozierendenrechte"
        return _get_or_create_role(db, role_name, description)

    # Fallback: aktuell werden nur HSBO-Domains unterstuetzt, aber falls weitere Domains zugelassen werden,
    # erhaelt der Nutzer vorerst die allgemeine Dozierendenrolle.
    #return _get_or_create_role(db, "faculty", "Dozierendenrechte")


def _get_or_create_role(db: Session, role_name: str, description: str | None = None) -> Role:
    role = db.query(Role).filter(Role.name == role_name).first()
    if role:
        return role

    role = Role(name=role_name, description=description)
    db.add(role)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        role = db.query(Role).filter(Role.name == role_name).first()
        if role:
            return role
        raise HTTPException(
            status.HTTP_500_INTERNAL_SERVER_ERROR,
            f"Rolle '{role_name}' konnte nicht angelegt werden. Bitte Rollen-Tabelle pruefen.",
        )

    return role


def _normalize_email(value: str) -> str:
    return (value or "").strip().lower()


def _is_professor_title(title: str | None) -> bool:
    if not title:
        return False
    return "prof" in title.lower()


def _split_full_name(full_name: str | None) -> Tuple[str | None, str | None]:
    if not full_name:
        return None, None
    parts = [part for part in full_name.strip().split() if part]
    if not parts:
        return None, None
    first = parts[0]
    last = " ".join(parts[1:]) or None
    return first, last


def _infer_names_from_email(email: str) -> Tuple[str | None, str | None]:
    local_part = email.split("@", 1)[0]
    if not local_part:
        return None, None

    normalized = local_part.replace(".", " ").replace("_", " ")
    normalized = re.sub(r"\d+", " ", normalized)
    normalized = " ".join(normalized.split())
    if not normalized:
        return None, None

    full_name = normalized.title()
    parts = full_name.split()
    if not parts:
        return None, None

    first = parts[0]
    last = " ".join(parts[1:]) or None
    return first, last


def _build_confirmation_link(token: str) -> str:
    separator = "&" if "?" in EMAIL_CONFIRMATION_URL else "?"
    return f"{EMAIL_CONFIRMATION_URL}{separator}token={token}"

def _compose_confirmation_email(user: User, verification: EmailVerification) -> tuple[str, str, str]:
    confirm_link = _build_confirmation_link(verification.token)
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


def _queue_confirmation_email(background_tasks: BackgroundTasks, user: User, verification: EmailVerification) -> None:
    confirm_link = _build_confirmation_link(verification.token)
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

    background_tasks.add_task(
        send_email,
        subject=subject,
        to_address=user.email,
        html_body=html_body,
        text_body=text_body,
    )


def _remove_open_email_verifications(db: Session, user: User) -> None:
    db.query(EmailVerification).filter(
        EmailVerification.user_id == user.id,
        EmailVerification.consumed_at.is_(None),
    ).delete(synchronize_session=False)


def _lock_account_after_failed_logins(
    db: Session,
    user: User,
    background_tasks: BackgroundTasks,
) -> None:
    user.is_active = False
    user.failed_login_attempts = MAX_FAILED_LOGIN_ATTEMPTS
    _remove_open_email_verifications(db, user)
    db.flush()
    verification = create_email_verification(db, user)
    confirm_link = _build_confirmation_link(verification.token)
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
    # Mail hier synchron versenden, da anschliessend eine HTTPException geworfen wird und BackgroundTasks sonst nicht laufen.
    send_email(
        subject=subject,
        to_address=user.email,
        html_body=html_body,
        text_body=text_body,
    )


def _build_password_reset_link(token: str) -> str:
    separator = "&" if "?" in PASSWORD_RESET_URL else "?"
    return f"{PASSWORD_RESET_URL}{separator}token={token}"


def _queue_password_reset_email(
    background_tasks: BackgroundTasks,
    user: User,
    token: PasswordResetToken,
) -> None:
    reset_link = _build_password_reset_link(token.token)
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


@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def register_user(
    payload: UserCreate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_session),
):
    normalized_email = _normalize_email(payload.email)

    existing = db.query(User).filter(User.email == normalized_email).first()
    if existing:
        raise HTTPException(status.HTTP_409_CONFLICT, "E-Mail ist bereits registriert.")

    # Rollen-Validierung fuer Professorinnen und Professoren sowie Lehrende
    is_professor_email = normalized_email.endswith("@hs-bochum.de")
    prof_entry: ProfessorValidation | None = None
    if is_professor_email:
        try:
            # Offizielle Mitarbeiter-Daten der HSBO werden von der Webseite in die Tb: prof_vallidierung gezogen, fuer die Validierung
            sync_professor_table(db)
        except RequestException as exc:
            raise HTTPException(
                status.HTTP_503_SERVICE_UNAVAILABLE,
                f"Professorenliste/Validierung konnte nicht geladen werden ({exc.__class__.__name__}). Bitte spaeter erneut versuchen.",
            )
        except RuntimeError as exc:
            raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(exc))

        prof_entry = db.query(ProfessorValidation).filter(ProfessorValidation.email == normalized_email).first()
        if not prof_entry:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                "E-Mail-Adresse gehoert laut Hochschuladressbuch zu keinem Professor. Registrierung abgebrochen.",
            )

    default_role = get_default_role(normalized_email, db, prof_entry)

    # Falls Email-Bestaetigung noetig, wird is_active aus der Hilfsmethode confirmation_required aufgerufen, die false returned
    confirmation_required = is_email_confirmation_required()

    provided_first = (payload.first_name or "").strip() or None
    provided_last = (payload.last_name or "").strip() or None

    inferred_first: str | None = None
    inferred_last: str | None = None

    if prof_entry:
        inferred_first, inferred_last = _split_full_name(prof_entry.full_name)

    if not inferred_first or not inferred_last:
        email_first, email_last = _infer_names_from_email(normalized_email)
        inferred_first = inferred_first or email_first
        inferred_last = inferred_last or email_last

    first_name = provided_first or inferred_first
    last_name = provided_last or inferred_last

    user = User(
        email=normalized_email,
        hashed_password=hash_password(payload.password),
        first_name=first_name,
        last_name=last_name,
        is_active=not confirmation_required,
    )
    db.add(user)
    db.flush()

    db.add(UserRole(user_id=user.id, role_id=default_role.id))

    db.commit()
    db.refresh(user)

    if confirmation_required:
        verification = create_email_verification(db, user)
        _queue_confirmation_email(background_tasks, user, verification)

    return UserOut.from_orm_user(user)


@router.post("/login", response_model=LoginResponse)
def login(
    payload: LoginRequest,
    response: Response,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_session),
):
    email = _normalize_email(payload.email)
    user = db.query(User).filter(User.email == email).first()
    if not user:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "E-Mail oder Passwort ist falsch.")

    if user.is_banned:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "Dein Konto wurde deaktiviert. Bitte kontaktiere die Verwaltung.",
        )

    if not user.is_active:
        if user.failed_login_attempts >= MAX_FAILED_LOGIN_ATTEMPTS:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                "Zu viele fehlgeschlagene Anmeldungen. Wir haben dir einen Bestaetigungslink geschickt.",
            )
        if is_email_confirmation_required():
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                "E-Mail-Adresse wurde noch nicht bestaetigt.",
            )
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "Dein Konto ist derzeit inaktiv. Bitte kontaktiere die Verwaltung.",
        )

    if not verify_password(payload.password, user.hashed_password):
        current_attempts = user.failed_login_attempts or 0
        new_attempts = current_attempts + 1
        if user.is_active and new_attempts >= MAX_FAILED_LOGIN_ATTEMPTS:
            _lock_account_after_failed_logins(db, user, background_tasks)
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                "Zu viele fehlgeschlagene Anmeldungen. Wir haben dir einen neuen Bestaetigungslink geschickt. Bitte setzte ggf. das Passwort zurueck.",
            )

        user.failed_login_attempts = min(new_attempts, MAX_FAILED_LOGIN_ATTEMPTS)
        db.commit()
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "E-Mail oder Passwort ist falsch.")

    if user.failed_login_attempts:
        user.failed_login_attempts = 0
        db.commit()

    #Bei mehrfacher Anmeldung alte Sessions loeschen, bevor eine neue Session geoeffent wird
    consume_active_sessions(db, user.id)

    #Session anlegen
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
    session_id: str | None = Cookie(default=None, alias=SESSION_COOKIE_NAME),
    db: Session = Depends(get_session),
):
    if session_id:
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


@router.get("/confirm-email")
def confirm_email(token: str, db: Session = Depends(get_session)):
    user = consume_email_verification(db, token)
    if not user:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Bestaetigungslink ist ungueltig oder abgelaufen.",
        )
    return {"message": "E-Mail erfolgreich bestaetigt. Du kannst dich jetzt anmelden."}


@router.post("/resend-confirmation")
def resend_confirmation(
    payload: ResendConfirmationRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_session),
):
    email = _normalize_email(payload.email)
    user = db.query(User).filter(User.email == email).first()
    if not user:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "E-Mail-Adresse wurde nicht gefunden.")

    if user.is_banned:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "Konto ist gesperrt. Bitte kontaktiere die Verwaltung.",
        )

    if not is_email_confirmation_required():
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "E-Mail-Bestaetigung ist aktuell nicht erforderlich.",
        )

    if user.is_active:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "E-Mail-Adresse ist bereits bestaetigt.",
        )

    try:
        verification = replace_email_verification(db, user)
    except RuntimeError as exc:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, str(exc))

    _queue_confirmation_email(background_tasks, user, verification)

    return {"message": "Bestaetigungs-E-Mail wurde erneut gesendet."}

@router.post("/forgot-password")
def forgot_password(
    payload: ForgotPasswordRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_session),
):
    
    # Es wird keine Fehlemeldung ausgegeben, sondern nur die Meldung, dass die Mail verschickt wurde
    email = _normalize_email(payload.email)
    user = db.query(User).filter(User.email == email).first()
    if not user:
        return {"success": True}

    try:
        token_row = create_reset_token(db, user)
    except RuntimeError as exc:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, str(exc))

    _queue_password_reset_email(background_tasks, user, token_row)
    return {"success": True}

@router.post("/reset-password")
def reset_password(payload: ResetPasswordRequest, db: Session = Depends(get_session)):
    token_row = consume_reset_token(db, payload.token)
    if not token_row:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Token ist ungueltig oder abgelaufen.")
    user = db.query(User).filter(User.id == token_row.user_id).first()
    if not user:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Token gehoert zu keinem Nutzer.")
    user.hashed_password = hash_password(payload.new_password)
    user.failed_login_attempts = 0
    user.is_active = True
    #ist noetig, falls der user sich entscheidet sein passwort zurueckzusetzen anstatt mail zu bestaetigen
    _remove_open_email_verifications(db, user)
    consume_active_sessions(db, user.id)
    db.commit()
    return {"success": True}
