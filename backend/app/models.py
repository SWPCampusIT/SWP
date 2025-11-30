from typing import Any, List, TYPE_CHECKING
from uuid import UUID

from datetime import datetime

from pydantic import BaseModel, EmailStr, field_validator

from backend.app.auth.password_policy import validate_password_strength

if TYPE_CHECKING:
    from backend.db.models import User

class UserCreate(BaseModel):
    email: EmailStr
    password: str
    first_name: str | None = None
    last_name: str | None = None

    @field_validator("email", mode="before")
    @classmethod
    def validate_domain(cls, value: str) -> str:
        if value is None:
            raise ValueError("E-Mail darf nicht leer sein.")
        lowered = str(value).strip().lower()
        allowed = ("@stud.hs-bochum.de", "@hs-bochum.de")
        if not lowered.endswith(allowed):
            raise ValueError("E-Mail muss eine Hochschuladresse sein.")
        return lowered

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: str) -> str:
        return validate_password_strength(value)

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

class ResendConfirmationRequest(BaseModel):
    email: EmailStr

class ForgotPasswordRequest(BaseModel):
    email: EmailStr

class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str

    @field_validator("new_password")
    @classmethod
    def validate_new_password(cls, value: str) -> str:
        return validate_password_strength(value)


class RoomOut(BaseModel):
    room_id: UUID
    code: str
    building_code: str
    floor: int
    room_number: int
    name: str | None
    capacity: int
    status: str
    has_beamer: bool
    has_hdmi: bool
    has_hybrid: bool
    image_url: str | None
    location_note: str | None
    map_coordinates: Any | None
    description: str | None
    created_at: datetime
    updated_at: datetime

    class Config:
        orm_mode = True

    @field_validator("status", mode="before")
    @classmethod
    def normalize_status(cls, value: Any) -> str:
        if hasattr(value, "value"):
            return value.value
        return str(value)


class RoomListResponse(BaseModel):
    rooms: List[RoomOut]


class BuildingHoursOut(BaseModel):
    weekday: int
    open_time: str
    close_time: str


class RoomDetailResponse(BaseModel):
    room: RoomOut
    building_hours: List[BuildingHoursOut]
