from typing import Any, List, TYPE_CHECKING, Literal
from uuid import UUID

from datetime import datetime

from pydantic import BaseModel, EmailStr, field_validator, Field, ConfigDict, model_validator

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
    registration_note: str | None = None

    @staticmethod
    def from_orm_user(user: "User", registration_note: str | None = None) -> "UserOut":
        return UserOut(
            id=user.id,
            email=user.email,
            roles=[role.name for role in user.roles],
            first_name=user.first_name,
            last_name=user.last_name,
            registration_note=registration_note,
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
    first_name: str | None = None
    last_name: str | None = None

class AdminUserOut(BaseModel):
    id: int
    email: EmailStr
    first_name: str | None = None
    last_name: str | None = None
    roles: List[str]
    is_active: bool
    is_banned: bool


class AdminUserListResponse(BaseModel):
    users: List[AdminUserOut]


class AdminUserUpdateRequest(BaseModel):
    roles: List[str] | None = None
    is_banned: bool | None = None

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

    model_config = ConfigDict(from_attributes=True)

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


class BuildingHourIn(BaseModel):
    weekday: int
    open_time: str
    close_time: str

    @field_validator("weekday")
    @classmethod
    def validate_weekday(cls, value: int) -> int:
        if value < 1 or value > 7:
            raise ValueError("wochentag muss zwischen 1 und 7 liegen.")
        return value


class BuildingCreateRequest(BaseModel):
    building_code: str
    hours: List[BuildingHourIn] = Field(default_factory=list)

    @field_validator("building_code")
    @classmethod
    def validate_building_code(cls, value: str) -> str:
        normalized = (value or "").strip().upper()
        if not normalized:
            raise ValueError("Gebäudecode darf nicht leer sein.")
        return normalized


class BuildingUpdateRequest(BaseModel):
    hours: List[BuildingHourIn] = Field(default_factory=list)


class BuildingOut(BaseModel):
    building_code: str
    room_count: int
    hours: List[BuildingHoursOut]


class BuildingListResponse(BaseModel):
    buildings: List[BuildingOut]


class BuildingDeleteResponse(BaseModel):
    building_code: str
    deleted_rooms: int
    deleted_bookings: int

class RoomAvailabilitySlot(BaseModel):
    start_time: str
    end_time: str
    status: Literal["frei", "belegt"]

class RoomUpcomingBooking(BaseModel):
    start_time: str
    end_time: str
    status: str
    max_participants: int
    confirmed_participants: int
    purpose: str
    group_type: str
    is_owner: bool = False
    is_private: bool = False
    can_view_private_details: bool = False

class RoomDetailResponse(BaseModel):
    room: RoomOut
    building_hours: List[BuildingHoursOut]
    availability_date: str
    availability_today: List[RoomAvailabilitySlot]
    availability_note: str | None = None
    is_bookable: bool
    bookable_reason: str | None = None
    upcoming_bookings: List[RoomUpcomingBooking]


class RoomAvailabilitySearchResponse(BaseModel):
    date: str
    start_time: str
    end_time: str
    room_codes: List[str]

class RoomCreateIn(BaseModel):
    code: str
    building_code: str
    floor: int
    room_number: int
    capacity: int
    status: Literal["buchbar", "reserviert", "gesperrt", "wartung"] = "buchbar"
    has_beamer: bool = True
    has_hdmi: bool = True
    has_hybrid: bool = False
    name: str | None = None
    description: str | None = None

    @field_validator("code")
    @classmethod
    def validate_code(cls, value: str) -> str:
        normalized = (value or "").strip().upper()
        if not normalized:
            raise ValueError("Raumcode darf nicht leer sein.")
        return normalized

    @field_validator("building_code")
    @classmethod
    def validate_building_code(cls, value: str) -> str:
        normalized = (value or "").strip().upper()
        if not normalized:
            raise ValueError("Gebäudecode darf nicht leer sein.")
        return normalized

    @field_validator("capacity")
    @classmethod
    def validate_capacity(cls, value: int) -> int:
        if value <= 0:
            raise ValueError("Kapazität muss größer als 0 sein.")
        return value

    @model_validator(mode="after")
    def validate_code_prefix_matches_building(self):
        if self.code and self.building_code and not self.code.startswith(self.building_code):
            raise ValueError(
                f"Raumcode muss mit dem Gebäudecode beginnen (z. B. {self.building_code}...)."
            )
        return self


class RoomUpdateIn(BaseModel):
    code: str | None = None
    building_code: str | None = None
    floor: int | None = None
    room_number: int | None = None
    capacity: int | None = None
    status: Literal["buchbar", "reserviert", "gesperrt", "wartung"] | None = None
    has_beamer: bool | None = None
    has_hdmi: bool | None = None
    has_hybrid: bool | None = None
    name: str | None = None
    description: str | None = None

    @field_validator("code")
    @classmethod
    def validate_code(cls, value: str | None) -> str | None:
        if value is None:
            return value
        normalized = value.strip().upper()
        if not normalized:
            raise ValueError("Raumcode darf nicht leer sein.")
        return normalized

    @field_validator("building_code")
    @classmethod
    def validate_building_code(cls, value: str | None) -> str | None:
        if value is None:
            return value
        normalized = value.strip().upper()
        if not normalized:
            raise ValueError("Gebäudecode darf nicht leer sein.")
        return normalized

    @field_validator("capacity")
    @classmethod
    def validate_capacity(cls, value: int | None) -> int | None:
        if value is not None and value <= 0:
            raise ValueError("Kapazität muss größer als 0 sein.")
        return value


class BookingInviteIn(BaseModel):
    email: EmailStr
    full_name: str | None = None


class BookingInviteAddRequest(BaseModel):
    invites: List[BookingInviteIn] = Field(default_factory=list)
    apply_to_series: bool = False


class BookingInviteOut(BaseModel):
    invite_id: int
    invite_code: UUID
    invitee_email: EmailStr
    invitee_name: str | None
    status: str
    recurrence_id: UUID | None = None
    recurrence_end: datetime | None = None
    recurring_note: str | None = None

    model_config = ConfigDict(from_attributes=True)


class RoomBookingCreate(BaseModel):
    room_code: str
    start_time: datetime
    end_time: datetime
    purpose: str
    description: str | None = None
    group_type: Literal["private", "public", "course"]
    max_participants: int
    invites: List[BookingInviteIn] = Field(default_factory=list)
    recurring: bool = False
    recurrence_end: datetime | None = None

    @field_validator("purpose")
    @classmethod
    def validate_purpose(cls, value: str) -> str:
        if not value or len(value.strip()) < 4:
            raise ValueError("Verwendungszweck muss mindestens 4 Zeichen haben.")
        return value.strip()

    @field_validator("max_participants")
    @classmethod
    def validate_participants(cls, value: int) -> int:
        if value <= 0:
            raise ValueError("Teilnehmerzahl muss positiv sein.")
        return value
    
    @field_validator("recurrence_end")
    @classmethod
    def validate_recurrence_end(cls, value: datetime | None, info):
        recurring = info.data.get("recurring", False)
        if recurring and value is None:
            raise ValueError("recurrence_end ist erforderlich für Wiederholungen.")
        return value


class RoomBookingOut(BaseModel):
    booking_id: UUID
    room: RoomOut
    start_time: datetime
    end_time: datetime
    purpose: str
    description: str | None
    group_type: str
    max_participants: int
    confirmed_participants: int
    status: str
    invites: List[BookingInviteOut]
    owner_id: int
    owner_name: str | None = None
    participant_status: str | None = None
    skipped_invites: list[str] = Field(default_factory=list)
    recurrence_id: UUID | None = None
    recurrence_end: datetime | None = None
    series_failures: list["RecurringBookingFailure"] = Field(default_factory=list)

    model_config = ConfigDict(from_attributes=True)


class AddInvitesResult(BaseModel):
    bookings: List[RoomBookingOut]
    failures: List["RecurringBookingFailure"] = Field(default_factory=list)
    skipped_invites: List[str] = Field(default_factory=list)


class JoinBookingsResponse(BaseModel):
    bookings: List[RoomBookingOut]


class RoomBookingUpdate(BaseModel):
    start_time: datetime | None = None
    end_time: datetime | None = None
    purpose: str | None = None
    description: str | None = None
    group_type: Literal["private", "public", "course"] | None = None
    max_participants: int | None = None
    apply_to_series: bool = False
    add_date: datetime | None = None
    cancel: bool = False
    cancel_series: bool = False

    @field_validator("max_participants")
    @classmethod
    def validate_max_participants(cls, value: int | None) -> int | None:
        if value is not None and value <= 0:
            raise ValueError("Teilnehmerzahl muss positiv sein.")
        return value


class RoomBookingListResponse(BaseModel):
    bookings: List[RoomBookingOut]


class BookingInviteSummaryOut(BaseModel):
    invite_id: int
    invite_code: UUID
    invitee_email: EmailStr
    invitee_name: str | None
    status: str
    booking_id: UUID
    room_code: str
    room_name: str | None
    building_code: str
    floor: int
    start_time: datetime
    end_time: datetime
    purpose: str
    description: str | None
    max_participants: int
    confirmed_participants: int
    recurrence_id: UUID | None = None
    recurrence_end: datetime | None = None
    recurring_note: str | None = None


class BookingInviteListResponse(BaseModel):
    invites: List[BookingInviteSummaryOut]


class BookingInviteDetailResponse(BaseModel):
    invite: BookingInviteSummaryOut


class RecurringBookingFailure(BaseModel):
    start_time: datetime
    end_time: datetime
    reason: str


class RecurringBookingResult(BaseModel):
    bookings: List[RoomBookingOut]
    failures: List[RecurringBookingFailure]


class BookingCreateResponse(BaseModel):
    booking: RoomBookingOut | None = None
    recurring_result: RecurringBookingResult | None = None


class UserSuggestion(BaseModel):
    email: EmailStr
    name: str | None = None
