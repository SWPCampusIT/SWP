import os
import secrets
from datetime import datetime, timedelta, timezone
from typing import List, Tuple
from fastapi import FastAPI
from pydantic import BaseModel, EmailStr, field_validator
from fastapi.middleware.cors import CORSMiddleware
from passlib.context import CryptContext

#imports login/regist.
from fastapi import HTTPException, status, Depends, Response, Cookie

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
    create_engine,
    func,
    text,
)
from sqlalchemy.orm import Session, declarative_base, relationship, sessionmaker

#Hashing
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


# Load env (simple way without python-dotenv)
DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://swp_app_rw:coszof-nepre8-fAbqy@camput-it-swp-projekt.j.aivencloud.com:23676/mydb?sslmode=require")
ALLOWED_ORIGIN = os.getenv("ALLOWED_ORIGIN", "http://localhost:3000")

# SQLAlchemy setup
engine = create_engine(DATABASE_URL)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()
SESSION_TTL_SECONDS = int(os.getenv("SESSION_TTL", "7200"))
SESSION_COOKIE_NAME = os.getenv("SESSION_COOKIE_NAME", "session_id")
SESSION_COOKIE_SECURE = os.getenv("SESSION_COOKIE_SECURE", "true").lower() == "true"
SESSION_COOKIE_SAMESITE = os.getenv("SESSION_COOKIE_SAMESITE", "strict")
    
#set DB-session
def get_session():
    db = SessionLocal()

    try:
        yield db
    finally:
        db.close()

#Base SQL-Basis --> Datenbankstrukur 
#BaseModel      --> Ein/Ausgabe Validierung. Objekt wird als JSON-Datei an das Backend gesendet, FASTAPI wandelt es in ein Python-Objekt um und validiert es

class User(Base):
    """User accounts for authentication and role management."""

    __tablename__ = "users"
    __table_args__ = (
        UniqueConstraint("email", name="uq_users_email"),
    )

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), nullable=False)
    hashed_password = Column(String(255), nullable=False)
    first_name = Column(String(100), nullable=True)
    last_name = Column(String(100), nullable=True)
    is_active = Column(Boolean, nullable=False, server_default=text("TRUE"))
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    roles = relationship(
        "Role",
        secondary="user_roles",
        back_populates="users",
        lazy="joined",
    )


class Role(Base):
    __tablename__ = "roles"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(50), unique=True, nullable=False)
    description = Column(String, nullable=True)

    users = relationship(
        "User",
        secondary="user_roles",
        back_populates="roles",
    )


class UserRole(Base):
    __tablename__ = "user_roles"

    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
    )
    role_id = Column(
        Integer,
        ForeignKey("roles.id", ondelete="CASCADE"),
        primary_key=True,
    )
    assigned_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

# User-Session
class UserSession(Base):
    __tablename__ = "sessions"

    id = Column(String(128), primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    last_seen = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class UserCreate(BaseModel):
    email: EmailStr
    password: str
    first_name: str | None = None
    last_name: str | None = None

    @field_validator("email")
    def validate_domain(cls, value: str) -> str:
        allowed = ("@stud.hs-bochum.de", "@hs-bochum.de")
        if not value.endswith(allowed):
            raise ValueError("E-Mail muss eine Hochschuladresse sein.")
        return value

class UserOut(BaseModel):
    id: int
    email: EmailStr
    roles: List[str]
    first_name: str | None
    last_name: str | None

    @staticmethod
    def from_orm_user(user: "User") -> "UserOut":
        return UserOut(
            id=user.id,
            email=user.email,
            roles=[role.name for role in user.roles],
            first_name=user.first_name,
            last_name=user.last_name,
        )
    

#Login
class LoginRequest(BaseModel):
    email: EmailStr
    password: str

class LoginResponse(BaseModel):
    id: int
    email: EmailStr
    roles: List[str]


class MeResponse(BaseModel):
    id: int
    email: EmailStr
    roles: List[str]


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


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


#####################OMAR ITEM-Verbindung Beispiel#############################

# Example model
class Item(Base):
    __tablename__ = "items"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False)

# Create tables if they do not exist
Base.metadata.create_all(bind=engine)


# Pydantic schemas
class ItemIn(BaseModel):
    name: str

class ItemOut(BaseModel):
    id: int
    name: str

app = FastAPI()

# CORS to allow Next.js dev origin
app.add_middleware(
    CORSMiddleware,
    allow_origins=[ALLOWED_ORIGIN],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/health")
def health():
    return {"status": "ok"}

@app.get("/items", response_model=List[ItemOut])
def list_items():
    db = SessionLocal()
    try:
        return db.query(Item).all()
    finally:
        db.close()

@app.post("/items", response_model=ItemOut)
def create_item(payload: ItemIn):
    db = SessionLocal()
    try:
        item = Item(name=payload.name)
        db.add(item)
        db.commit()
        db.refresh(item)
        return item
    finally:
        db.close()


#####################OMAR ITEM-Verbindung Beispiel#############################


@app.post("/auth/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def register_user(payload: UserCreate, db: Session = Depends(get_session)):
    existing = db.query(User).filter(User.email == payload.email).first()
    if existing:
        raise HTTPException(status.HTTP_409_CONFLICT, "E-Mail ist bereits registriert.")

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

#Login-Endpoint Überprüfung
@app.post("/auth/login", response_model=LoginResponse)
def login(payload: LoginRequest, response: Response, db: Session = Depends(get_session)):
    user = db.query(User).filter(User.email == payload.email).first()
    if not user:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "E-Mail nicht gefunden.")

    #Prüfen des Passworts: Berechnet den Hash erneut und vergleicht mit dem gespeichert Hash in der DB | OHNE zu "dehashen"
    if not pwd_context.verify(payload.password, user.hashed_password):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Passwort ist falsch.")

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

    roles = [role.name for role in user.roles]
    return LoginResponse(id=user.id, email=user.email, roles=roles)


@app.get("/auth/me", response_model=MeResponse)
def auth_me(session_info: Tuple[str, User] = Depends(require_session)):
    _, user = session_info
    return MeResponse(
        id=user.id,
        email=user.email,
        roles=[role.name for role in user.roles],
    )


@app.post("/auth/logout")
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
