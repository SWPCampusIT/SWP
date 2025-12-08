import os
from datetime import datetime, time
from typing import Tuple
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload, selectinload
from zoneinfo import ZoneInfo

from backend.db.session import get_session
from backend.db.models import BuildingHours, Room, RoomBooking, RoomBookingInvite, User
from backend.app.models import (
    BookingInviteDetailResponse,
    BookingInviteListResponse,
    BookingInviteSummaryOut,
    RoomBookingCreate,
    RoomBookingListResponse,
    RoomBookingOut,
)
from backend.app.auth.router import require_session

router = APIRouter()

UNBOOKABLE_ROOM_STATES = {"gesperrt", "wartung"}
CANCELLED_BOOKING_STATES = {"cancelled", "rejected"}
STUDENT_MAX_DURATION_HOURS = 24
BOOKING_TIMEZONE = os.getenv("BOOKING_TIMEZONE", "Europe/Berlin")
LOCAL_TZ = ZoneInfo(BOOKING_TIMEZONE)


def _user_roles(user: User) -> set[str]:
    return {role.name for role in user.roles}


def _ensure_room_bookable(room: Room) -> None:
    if room.status in UNBOOKABLE_ROOM_STATES:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"Raum {room.code} kann aktuell nicht gebucht werden (Status: {room.status}).",
        )


def _combine_datetime(base: datetime, time_value) -> datetime:
    combined = datetime.combine(base.date(), time_value)
    # align timezone with incoming datetime (FastAPI expects tz-aware values)
    if base.tzinfo:
        return combined.replace(tzinfo=base.tzinfo)
    return combined


def _to_local_timezone(moment: datetime) -> datetime:
    if moment.tzinfo is None:
        return moment.replace(tzinfo=LOCAL_TZ)
    return moment.astimezone(LOCAL_TZ)


def _ensure_within_hours(db: Session, room: Room, start_time: datetime, end_time: datetime) -> None:
    if start_time.date() != end_time.date():
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Buchungen über mehrere Tage sind aktuell nicht erlaubt.",
        )
    weekday = start_time.isoweekday()  # Montag=1
    hours = (
        db.query(BuildingHours)
        .filter(
            BuildingHours.building_code == room.building_code,
            BuildingHours.weekday == weekday,
        )
        .first()
    )
    if not hours:
        fallback = _default_hours_for_weekday(weekday)
        if not fallback:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                f"Für Gebäude {room.building_code} liegen keine Öffnungszeiten am gewählten Tag vor.",
            )
        open_time_value, close_time_value = fallback
    else:
        open_time_value, close_time_value = hours.open_time, hours.close_time

    open_dt = _combine_datetime(start_time, open_time_value)
    close_dt = _combine_datetime(start_time, close_time_value)
    if not (open_dt <= start_time < close_dt):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"Startzeit liegt außerhalb der Öffnungszeiten ({open_time_value}-{close_time_value}).",
        )
    if not (open_dt < end_time <= close_dt):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"Endzeit liegt außerhalb der Öffnungszeiten ({open_time_value}-{close_time_value}).",
        )


def _default_hours_for_weekday(weekday: int) -> tuple[time, time] | None:
    if weekday == 7:
        return None
    open_time_value = time(hour=6, minute=0)
    close_time_value = time(hour=18, minute=0)
    return open_time_value, close_time_value


def _ensure_no_overlap(db: Session, room: Room, start_time: datetime, end_time: datetime) -> None:
    overlapping = (
        db.query(RoomBooking)
        .filter(RoomBooking.room_id == room.room_id)
        .filter(~RoomBooking.status.in_(CANCELLED_BOOKING_STATES))
        .filter(RoomBooking.start_time < end_time)
        .filter(RoomBooking.end_time > start_time)
        .first()
    )
    if overlapping:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Der Raum ist in diesem Zeitraum bereits belegt.",
        )


def _apply_role_limits(user: User, max_participants: int, start_time: datetime, end_time: datetime, room: Room) -> None:
    duration_hours = (end_time - start_time).total_seconds() / 3600
    roles = _user_roles(user)
    if "student" in roles and duration_hours > STUDENT_MAX_DURATION_HOURS:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"Studierende dürfen maximal {STUDENT_MAX_DURATION_HOURS} Stunden am Stück buchen.",
        )
    if max_participants > room.capacity:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Teilnehmerzahl überschreitet die Raumkapazität.",
        )


def _normalize_invite_payload(invite_payload):
    email = str(invite_payload.email).strip().lower()
    name = invite_payload.full_name.strip() if invite_payload.full_name else None
    return RoomBookingInvite(invitee_email=email, invitee_name=name)


def _invite_to_summary(invite: RoomBookingInvite) -> BookingInviteSummaryOut:
    booking = invite.booking
    room = booking.room
    return BookingInviteSummaryOut(
        invite_id=invite.invite_id,
        invite_code=invite.invite_code,
        invitee_email=invite.invitee_email,
        invitee_name=invite.invitee_name,
        status=invite.status,
        booking_id=booking.booking_id,
        room_code=room.code,
        room_name=room.name,
        building_code=room.building_code,
        floor=room.floor,
        start_time=booking.start_time,
        end_time=booking.end_time,
        purpose=booking.purpose,
        description=booking.description,
    )


def _get_invite_by_code(db: Session, invite_code: UUID) -> RoomBookingInvite | None:
    return (
        db.query(RoomBookingInvite)
        .options(joinedload(RoomBookingInvite.booking).joinedload(RoomBooking.room))
        .filter(RoomBookingInvite.invite_code == invite_code)
        .first()
    )


def _ensure_invite_access(invite: RoomBookingInvite, user: User) -> None:
    if invite.invitee_email != user.email:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Diese Einladung gehoert nicht zu deinem Konto.")
    if invite.status != "pending":
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Diese Einladung wurde bereits beantwortet.",
        )


@router.post("/", response_model=RoomBookingOut, status_code=status.HTTP_201_CREATED)
def create_booking(
    payload: RoomBookingCreate,
    session_info: Tuple[str, User] = Depends(require_session),
    db: Session = Depends(get_session),
):
    _, user = session_info
    room = db.query(Room).filter(Room.code == payload.room_code).first()
    if not room:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Der angegebene Raum existiert nicht.")
    _ensure_room_bookable(room)

    start_local = _to_local_timezone(payload.start_time)
    end_local = _to_local_timezone(payload.end_time)

    if end_local <= start_local:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Endzeit muss nach der Startzeit liegen.")

    _ensure_within_hours(db, room, start_local, end_local)
    _ensure_no_overlap(db, room, start_local, end_local)
    _apply_role_limits(user, payload.max_participants, start_local, end_local, room)

    booking = RoomBooking(
        room=room,
        user_id=user.id,
        start_time=start_local,
        end_time=end_local,
        purpose=payload.purpose.strip(),
        description=payload.description,
        group_type=payload.group_type,
        max_participants=payload.max_participants,
        status="confirmed",
    )
    if payload.invites:
        booking.invites = [_normalize_invite_payload(invite) for invite in payload.invites]

    db.add(booking)
    db.commit()
    db.refresh(booking)

    return RoomBookingOut.model_validate(booking, from_attributes=True)


def _can_view_all(user: User) -> bool:
    return bool({"admin", "faculty", "prof"} & _user_roles(user))


@router.get("/", response_model=RoomBookingListResponse)
def list_bookings(
    room_code: str | None = Query(default=None),
    status_filter: str | None = Query(default=None),
    include_all: bool = Query(
        default=False,
        description="Nur für Rollen mit erweiterten Rechten. Zeigt sonst nur eigene Buchungen.",
    ),
    session_info: Tuple[str, User] = Depends(require_session),
    db: Session = Depends(get_session),
):
    _, user = session_info
    query = (
        db.query(RoomBooking)
        .join(Room)
        .options(joinedload(RoomBooking.room), selectinload(RoomBooking.invites))
    )

    if not include_all or not _can_view_all(user):
        query = query.filter(RoomBooking.user_id == user.id)

    if room_code:
        query = query.filter(Room.code == room_code)

    if status_filter:
        query = query.filter(RoomBooking.status == status_filter)

    bookings = query.order_by(RoomBooking.start_time.asc()).all()
    return RoomBookingListResponse(
        bookings=[RoomBookingOut.model_validate(entry, from_attributes=True) for entry in bookings]
    )


@router.get("/invites", response_model=BookingInviteListResponse)
def list_invites_for_user(
    session_info: Tuple[str, User] = Depends(require_session),
    db: Session = Depends(get_session),
):
    _, user = session_info
    invites = (
        db.query(RoomBookingInvite)
        .join(RoomBooking)
        .options(joinedload(RoomBookingInvite.booking).joinedload(RoomBooking.room))
        .filter(RoomBookingInvite.invitee_email == user.email)
        .order_by(RoomBooking.start_time.asc())
        .all()
    )
    return BookingInviteListResponse(invites=[_invite_to_summary(invite) for invite in invites])


@router.get("/invites/{invite_code}", response_model=BookingInviteDetailResponse)
def get_invite(invite_code: UUID, db: Session = Depends(get_session)):
    invite = _get_invite_by_code(db, invite_code)
    if not invite:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Einladung wurde nicht gefunden.")
    return BookingInviteDetailResponse(invite=_invite_to_summary(invite))


@router.post("/invites/{invite_code}/accept", response_model=BookingInviteSummaryOut)
def accept_invite(
    invite_code: UUID,
    session_info: Tuple[str, User] = Depends(require_session),
    db: Session = Depends(get_session),
):
    _, user = session_info
    invite = _get_invite_by_code(db, invite_code)
    if not invite:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Einladung wurde nicht gefunden.")
    _ensure_invite_access(invite, user)

    invite.status = "accepted"
    db.commit()
    db.refresh(invite)
    return _invite_to_summary(invite)


@router.post("/invites/{invite_code}/decline", response_model=BookingInviteSummaryOut)
def decline_invite(
    invite_code: UUID,
    session_info: Tuple[str, User] = Depends(require_session),
    db: Session = Depends(get_session),
):
    _, user = session_info
    invite = _get_invite_by_code(db, invite_code)
    if not invite:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Einladung wurde nicht gefunden.")
    _ensure_invite_access(invite, user)

    invite.status = "declined"
    db.commit()
    db.refresh(invite)
    return _invite_to_summary(invite)
