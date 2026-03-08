from datetime import datetime, time
from typing import List, Tuple
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from backend.app.bookings.mappers import normalize_invite_payload
from backend.app.bookings.policy import BookingPolicy
from backend.app.bookings.utils import combine_datetime, normalize_email
from backend.app.constants import (
    BOOKING_INVITE_STATUSES,
    CANCELLED_BOOKING_STATES,
    LOCAL_TZ,
    ROOM_STATUSES,
    UNBOOKABLE_ROOM_STATES,
)
from backend.db.models import BuildingHours, Room, RoomBooking, RoomBookingInvite, User


def _can_book_reserved_room(policy: BookingPolicy) -> bool:
    return policy.priority >= 40


def ensure_room_bookable(room: Room, policy: BookingPolicy) -> None:
    if room.status == ROOM_STATUSES["reserviert"] and _can_book_reserved_room(policy):
        return
    if room.status in UNBOOKABLE_ROOM_STATES:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"Raum {room.code} kann aktuell nicht gebucht werden (Status: {room.status}).",
        )


def default_hours_for_weekday(weekday: int) -> tuple[time, time] | None:
    if weekday == 7:
        return None
    open_time_value = time(hour=6, minute=0)
    close_time_value = time(hour=18, minute=0)
    return open_time_value, close_time_value


def ensure_within_hours(db: Session, room: Room, start_time: datetime, end_time: datetime) -> None:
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
        fallback = default_hours_for_weekday(weekday)
        if not fallback:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                f"Für Gebäude {room.building_code} liegen keine Öffnungszeiten am gewählten Tag vor.",
            )
        open_time_value, close_time_value = fallback
    else:
        open_time_value, close_time_value = hours.open_time, hours.close_time

    open_dt = combine_datetime(start_time, open_time_value)
    close_dt = combine_datetime(start_time, close_time_value)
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


def ensure_no_overlap(
    db: Session,
    room: Room,
    start_time: datetime,
    end_time: datetime,
    ignore_booking_id: UUID | None = None,
) -> List[RoomBooking]:
    """
    Prueft auf Ueberschneidungen.
    Gibt Liste der ueberschneidenden Buchungen zurueck (statt direkt Fehler zu werfen),
    damit der Caller (die Policy) entscheiden kann, ob Konflikt oder Override.
    """
    query = (
        db.query(RoomBooking)
        .options(joinedload(RoomBooking.user))
        .filter(RoomBooking.room_id == room.room_id)
        .filter(~RoomBooking.status.in_(CANCELLED_BOOKING_STATES))
        .filter(RoomBooking.start_time < end_time)
        .filter(RoomBooking.end_time > start_time)
        # Lock to prevent race conditions during check/delete
        .with_for_update(of=RoomBooking)
    )
    if ignore_booking_id:
        query = query.filter(RoomBooking.booking_id != ignore_booking_id)
    return query.all()


def process_invites(
    invites_payload,
    policy: BookingPolicy,
    db: Session,
    owner_email: str,
) -> Tuple[List[RoomBookingInvite], List[str]]:
    normalized_invites: List[RoomBookingInvite] = []
    skipped_emails: List[str] = []
    seen_emails: set[str] = set()

    def _is_hs_domain(email: str) -> bool:
        return email.endswith("@hs-bochum.de")
    def _is_student_domain(email: str) -> bool:
        return email.endswith("@stud.hs-bochum.de")

    allowed_external = policy.can_invite_external

    for invite in invites_payload:
        target_email = str(invite.email).strip().lower()
        if target_email == owner_email:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                "Du kannst dich nicht selbst einladen.",
            )
        if target_email in seen_emails:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                "Mehrfache Einladung derselben Person ist nicht möglich.",
            )
        
        # Policy Check: Wen darf ich einladen?
        if not allowed_external:
            # Wenn ich nur intern einladen darf (Student)
            if _is_hs_domain(target_email):
                 raise HTTPException(
                    status.HTTP_400_BAD_REQUEST,
                    "Du darfst keine Professoren/Hochschul-Accounts einladen.",
                )
            if not _is_student_domain(target_email):
                skipped_emails.append(target_email)
                continue
            
            # Pruefen ob User existiert (Studenten koennen nur registrierte User einladen)
            invitee = db.query(User).filter(User.email == target_email).first()
            if invitee:
                # Hier koennte man theoretisch noch pruefen, ob der Invitee auch Student ist.
                # Aber die Domain-Pruefung @stud.hs-bochum.de deckt das meist ab.
                seen_emails.add(target_email)
                normalized_invites.append(normalize_invite_payload(invite))
            else:
                skipped_emails.append(target_email)
        else:
            # Priviligierte User koennen freier einladen.
            # Wir behalten die Logik bei, dass externe/unregistrierte erstmal geskippt werden,
            # um Spam zu vermeiden oder weil das System nur registrierte User handhabt.
            invitee = db.query(User).filter(User.email == target_email).first()
            if not invitee:
                skipped_emails.append(target_email)
                continue
            seen_emails.add(target_email)
            normalized_invites.append(normalize_invite_payload(invite))

    return normalized_invites, skipped_emails


def ensure_invite_access(invite: RoomBookingInvite, user: User) -> None:
    if invite.invitee_email != normalize_email(user.email):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Diese Einladung gehört nicht zu deinem Konto.")
    if invite.status != BOOKING_INVITE_STATUSES["pending"]:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Diese Einladung wurde bereits beantwortet.",
        )


def sync_room_status(db: Session, room: Room) -> None:
    if room.status in UNBOOKABLE_ROOM_STATES:
        return

    now_local = datetime.now(LOCAL_TZ)
    current_exists = (
        db.query(RoomBooking.booking_id)
        .filter(RoomBooking.room_id == room.room_id)
        .filter(~RoomBooking.status.in_(CANCELLED_BOOKING_STATES))
        .filter(RoomBooking.start_time <= now_local)
        .filter(RoomBooking.end_time > now_local)
        .first()
        is not None
    )

    future_exists = False
    if not current_exists:
        future_exists = (
            db.query(RoomBooking.booking_id)
            .filter(RoomBooking.room_id == room.room_id)
            .filter(~RoomBooking.status.in_(CANCELLED_BOOKING_STATES))
            .filter(RoomBooking.start_time > now_local)
            .first()
            is not None
        )

    new_status = ROOM_STATUSES["buchbar"]
    if current_exists or future_exists:
        new_status = ROOM_STATUSES["reserviert"]

    if room.status != new_status:
        room.status = new_status
        db.flush()
