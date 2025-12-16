from datetime import datetime, time
from typing import Tuple
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload, selectinload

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
from backend.app.constants import (
    BOOKING_INVITE_STATUSES,
    BOOKING_STATUSES,
    CANCELLED_BOOKING_STATES,
    LOCAL_TZ,
    ROOM_STATUSES,
    STUDENT_MAX_DURATION_HOURS,
    UNBOOKABLE_ROOM_STATES,
)

router = APIRouter()

PRIVILEGED_OVERRIDE_ROLES = {"prof", "faculty", "admin"}

#Hinterlegte Berechtigungen des Users zurückgeben (in Kleinbuchstaben vereinheitlicht)
def _user_roles(user: User) -> set[str]:
    normalized_roles = set()
    for role in user.roles:
        if not role or not role.name:
            continue
        normalized_roles.add(role.name.strip().lower())
    return normalized_roles

#Sicherstellen, dass der Raum buchbar ist
def _ensure_room_bookable(room: Room) -> None:
    if room.status in UNBOOKABLE_ROOM_STATES:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"Raum {room.code} kann aktuell nicht gebucht werden (Status: {room.status}).",
        )

# #Zwischen-Rechnung um mit Zeiten besser rechnen zu können (wir erhalten über die api route time rechnen diese in eine Datetime um)
def _combine_datetime(base: datetime, time_value) -> datetime:
    combined = datetime.combine(base.date(), time_value)
    # align timezone with incoming datetime (FastAPI expects tz-aware values)
    if base.tzinfo:
        return combined.replace(tzinfo=base.tzinfo)
    return combined

# Hilfsfunktion damit Zeiten vergleichbar sind, werden diese in dieselbe Zeitzone umgerechnet
def _to_local_timezone(moment: datetime) -> datetime:
    if moment.tzinfo is None:
        return moment.replace(tzinfo=LOCAL_TZ)
    return moment.astimezone(LOCAL_TZ)

#Sicherstellen, dass Buchung innerhalb Gebäudeöffnungszeiten liegen, sonst werden Default-Werte genutzt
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

#Fallback für Default-werte (Sonntag = geschlossen)
def _default_hours_for_weekday(weekday: int) -> tuple[time, time] | None:
    if weekday == 7:
        return None
    open_time_value = time(hour=6, minute=0)
    close_time_value = time(hour=18, minute=0)
    return open_time_value, close_time_value

#Sicherstellen, dass nicht mehrere Buchungen zur selben Zeit gebucht werden können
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

# Ob User die Rechte hat bereits vorhande Buchungen zu "überschreiben/stornieren"
def _has_override_privileges(user: User) -> bool:
    return bool(PRIVILEGED_OVERRIDE_ROLES & _user_roles(user))

# Stornieren von Buchungen und zugehörigen Einladungen
def _cancel_booking(booking: RoomBooking, new_status: str | None = None) -> None:
    target_status = new_status or BOOKING_STATUSES["cancelled"]
    booking.status = target_status
    booking.updated_at = datetime.now(tz=LOCAL_TZ)
    for invite in booking.invites:
        invite.status = BOOKING_INVITE_STATUSES["cancelled"]

# FÜr User mit höheren Rechten um Buchungen zu "überbuchen" und die von niedrig priorisierten Usern zu canceln
def _cancel_conflicting_bookings_for_override(
    db: Session,
    room: Room,
    start_time: datetime,
    end_time: datetime,
    acting_user: User,
) -> None:
    #Prüft ob Rechte vorhanden sind, wenn nicht wird die Fehlermeldung in der Route für neue Raumbuchungen ermittelt und zurückgegeben
    if not _has_override_privileges(acting_user):
        return

    # Überprüfen welche Buchungen "überlappen" und nicht storniert sind
    overlapping = (
        db.query(RoomBooking)
        .filter(RoomBooking.room_id == room.room_id)
        .filter(~RoomBooking.status.in_(CANCELLED_BOOKING_STATES))
        .filter(RoomBooking.start_time < end_time)
        .filter(RoomBooking.end_time > start_time)
        #sperrt Datensätze um Race-Condition zu vermeiden
        .with_for_update(of=RoomBooking)
        .all()
    )
    # Buchungen von Usern die nicht storniert werden dürfen (priviligiert Rechte)
    protected_conflicts = []
    # Buchungen von Usern die STORNIER werden dürfen (niedrige Rechte z.B. Student)
    cancellable = []

    # Ermitteln welche Buchungen sich überschneiden und filtern, ob Konflikte durch priviligierte Nutzer z.B. prof. entstehen 
    for entry in overlapping:
        entry_roles = _user_roles(entry.user) if entry.user else set()
        if PRIVILEGED_OVERRIDE_ROLES & entry_roles:
            protected_conflicts.append(entry)
        else:
            cancellable.append(entry)

    # Wenn Konflikte enstehen, wird die Überbuchung abgebrochen
    if protected_conflicts:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Dieser Zeitraum ist bereits durch eine priorisierte Buchung belegt.",
        )

    # Ansonsten wird der gebuchten Räume durch cancelled aktualisiert, damit der User mit höheren Rechten den Raum buchen kann
    for entry in cancellable:
        _cancel_booking(entry)

    if cancellable:
        db.flush()

# Eine einfache Methode das der Status aktualisiert wird bei bereits einer Buchung. MUSS noch angepasst werden!
def _sync_room_status(db: Session, room: Room) -> None:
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

#Sicherstellen von Rollenbasierten Limits (z.B. max. Buchungsdauer für Studenten) + Überprüfung der Teilnehmerzahl und Raumkapazität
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

# Wandelt ein Invite aus dem Request in ein RoomBookingInvite-ORM-Objekt um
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
        max_participants=booking.max_participants,
        confirmed_participants=booking.confirmed_participants,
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
    if invite.status != BOOKING_INVITE_STATUSES["pending"]:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Diese Einladung wurde bereits beantwortet.",
        )


# Route zum Erstellen neuer Buchungen inklusive optionaler Einladungen.
# Prueft Status, Oeffnungszeiten, Konflikte und Rollen-Limits.
# Legt Buchungen und Einladungen in der DB an.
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
    #sicherstellen das der Raum überhaupt buchbar ist
    _ensure_room_bookable(room)

    start_local = _to_local_timezone(payload.start_time)
    end_local = _to_local_timezone(payload.end_time)

    if end_local <= start_local:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Endzeit muss nach der Startzeit liegen.")
    now_local = datetime.now(LOCAL_TZ)
    if start_local < now_local:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Vergangene Zeiträume können nicht mehr gebucht werden.",
        )

    _ensure_within_hours(db, room, start_local, end_local)
    _cancel_conflicting_bookings_for_override(db, room, start_local, end_local, user)
    _ensure_no_overlap(db, room, start_local, end_local)
    guest_count = max(payload.max_participants, 0)
    total_participants = guest_count + 1  # Buchender zaehlt auto. mit
    _apply_role_limits(user, total_participants, start_local, end_local, room)

    initial_confirmed = 1
    booking = RoomBooking(
        room=room,
        user_id=user.id,
        start_time=start_local,
        end_time=end_local,
        purpose=payload.purpose.strip(),
        description=payload.description,
        group_type=payload.group_type,
        max_participants=total_participants,
        confirmed_participants=initial_confirmed,
        status=BOOKING_STATUSES["confirmed"],
    )
    owner_email = user.email.strip().lower()
    if payload.invites:
        normalized_invites = []
        for invite in payload.invites:
            target_email = str(invite.email).strip().lower()
            if target_email == owner_email:
                raise HTTPException(
                    status.HTTP_400_BAD_REQUEST,
                    "Du kannst dich nicht selbst einladen.",
                )
            normalized_invites.append(_normalize_invite_payload(invite))
        booking.invites = normalized_invites

    db.add(booking)
    db.flush()
    #_sync_room_status(db, room)
    db.commit()
    db.refresh(booking)

    return RoomBookingOut.model_validate(booking, from_attributes=True)

# Prüfung ob User Rollen mit erweiterte Einsichtsrechte hat (z.B. Student kann nur eigene Buchungen sehen, Admin und Facil. alle!)
def _can_view_all(user: User) -> bool:
    return bool({"admin", "faculty"} & _user_roles(user))

# Route zum Auflisten der Buchungen
# Filtermöglichkeit gesetzt, muss noch im frontend angepasst werden
@router.get("/", response_model=RoomBookingListResponse)
def list_bookings(
    room_code: str | None = Query(default=None),
    status_filter: str | None = Query(default=None),
    session_info: Tuple[str, User] = Depends(require_session),
    db: Session = Depends(get_session),
):
    _, user = session_info
    query = (
        db.query(RoomBooking)
        .join(Room)
        .options(joinedload(RoomBooking.room), selectinload(RoomBooking.invites))
    )

    if not _can_view_all(user):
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

    booking = invite.booking
    if booking.status in CANCELLED_BOOKING_STATES:
        invite.status = BOOKING_INVITE_STATUSES["declined"]
        db.commit()
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Diese Einladung kann nicht mehr angenommen werden, da die Buchung nicht mehr aktiv ist.",
        )

    if booking.confirmed_participants >= booking.max_participants:
        invite.status = BOOKING_INVITE_STATUSES["declined"]
        db.commit()
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Die Raumkapazität für diese Buchung ist bereits ausgeschöpft. Einladung wurde automatisch abgelehnt.",
        )

    invite.status = BOOKING_INVITE_STATUSES["accepted"]
    booking.confirmed_participants += 1
    booking.updated_at = datetime.now(tz=LOCAL_TZ)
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

    invite.status = BOOKING_INVITE_STATUSES["declined"]
    db.commit()
    db.refresh(invite)
    return _invite_to_summary(invite)
