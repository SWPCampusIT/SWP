from datetime import datetime, time
from typing import Tuple, List
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload, selectinload

from backend.db.session import get_session
from backend.db.models import BuildingHours, Room, RoomBooking, RoomBookingInvite, User, ProfessorValidation
from backend.app.models import (
    BookingInviteDetailResponse,
    BookingInviteListResponse,
    BookingInviteOut,
    BookingInviteSummaryOut,
    UserSuggestion,
    RoomBookingCreate,
    RoomBookingListResponse,
    RoomBookingOut,
    RoomBookingUpdate,
    RoomOut,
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
    MAX_INVITE_FACTOR,
    STUDENT_MAX_ACTIVE_BOOKINGS,
    STUDENT_MAX_ACTIVE_BOOKINGS,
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
def _ensure_no_overlap(
    db: Session,
    room: Room,
    start_time: datetime,
    end_time: datetime,
    ignore_booking_id: UUID | None = None,
) -> None:
    query = (
        db.query(RoomBooking)
        .filter(RoomBooking.room_id == room.room_id)
        .filter(~RoomBooking.status.in_(CANCELLED_BOOKING_STATES))
        .filter(RoomBooking.start_time < end_time)
        .filter(RoomBooking.end_time > start_time)
    )
    if ignore_booking_id:
        query = query.filter(RoomBooking.booking_id != ignore_booking_id)
    overlapping = query.first()
    if overlapping:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Der Raum ist in diesem Zeitraum bereits belegt.",
        )

# Zusätzlicher Check: Studierende dürfen nicht parallel zu bestehenden eigenen Buchungen buchen
def _ensure_no_overlap_for_user_student(
    db: Session,
    user: User,
    start_time: datetime,
    end_time: datetime,
    ignore_booking_id: UUID | None = None,
) -> None:
    if "student" not in _user_roles(user):
        return
    query = (
        db.query(RoomBooking)
        .filter(RoomBooking.user_id == user.id)
        .filter(~RoomBooking.status.in_(CANCELLED_BOOKING_STATES))
        .filter(RoomBooking.start_time < end_time)
        .filter(RoomBooking.end_time > start_time)
    )
    if ignore_booking_id:
        query = query.filter(RoomBooking.booking_id != ignore_booking_id)
    if query.first():
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Du hast in diesem Zeitraum bereits eine andere Buchung.",
        )

# Limit für aktive/kommende Buchungen bei Studierenden
def _ensure_student_active_booking_limit(
    db: Session,
    user: User,
    ignore_booking_id: UUID | None = None,
) -> None:
    if "student" not in _user_roles(user):
        return
    query = (
        db.query(RoomBooking)
        .filter(RoomBooking.user_id == user.id)
        .filter(~RoomBooking.status.in_(CANCELLED_BOOKING_STATES))
        .filter(RoomBooking.end_time > datetime.now(tz=LOCAL_TZ))
    )
    if ignore_booking_id:
        query = query.filter(RoomBooking.booking_id != ignore_booking_id)
    active_count = query.count()
    if active_count >= STUDENT_MAX_ACTIVE_BOOKINGS:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"Studierende dürfen maximal {STUDENT_MAX_ACTIVE_BOOKINGS} aktive Buchungen haben.",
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

# Prüfung ob Studenten auch nur registrierte Studenten eingeladen haben, Selbst-/Mehrfach-Einladungen blockieren.
# Für privilegierte Rollen werden Einladungen an nicht registrierte E-Mails übersprungen und separat zurückgegeben.
def _validate_invites_for_user(
    invites_payload,
    acting_user: User,
    db: Session,
    owner_email: str,
) -> tuple[list[RoomBookingInvite], list[str]]:
    roles = _user_roles(acting_user)
    normalized_invites: list[RoomBookingInvite] = []
    skipped_emails: list[str] = []
    seen_emails: set[str] = set()

    def _is_hs_domain(email: str) -> bool:
        return email.endswith("@hs-bochum.de")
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
        if "student" in roles:
            invitee = db.query(User).filter(User.email == target_email).first()
            if invitee:
                if "student" not in _user_roles(invitee):
                    raise HTTPException(
                        status.HTTP_400_BAD_REQUEST,
                        "Studierende dürfen nur registrierte Studierende einladen.",
                    )
                seen_emails.add(target_email)
                normalized_invites.append(_normalize_invite_payload(invite))
            else:
                if _is_hs_domain(target_email):
                    raise HTTPException(
                        status.HTTP_400_BAD_REQUEST,
                        "Studierende dürfen keine Professoren/Hochschul-Accounts einladen.",
                    )
                skipped_emails.append(target_email)
        else:
            invitee = db.query(User).filter(User.email == target_email).first()
            if not invitee:
                skipped_emails.append(target_email)
                continue
            seen_emails.add(target_email)
            normalized_invites.append(_normalize_invite_payload(invite))
    return normalized_invites, skipped_emails
        
def _can_edit_booking(user: User, booking: RoomBooking) -> bool:
    if booking.user_id == user.id:
        return True
    return bool(PRIVILEGED_OVERRIDE_ROLES & _user_roles(user))


def _can_view_booking(user: User, booking: RoomBooking) -> bool:
    if booking.user_id == user.id:
        return True
    normalized = user.email.strip().lower()
    return any(invite.invitee_email == normalized for invite in booking.invites) or _can_view_all(user)


def _normalize_email(value: str) -> str:
    return value.strip().lower()

@router.get("/users/search", response_model=list[UserSuggestion])
def search_users(
    q: str = Query(..., min_length=2, max_length=100),
    limit: int = Query(5, ge=1, le=20),
    session_info: Tuple[str, User] = Depends(require_session),
    db: Session = Depends(get_session),
):
    pattern = f"%{q.lower()}%"
    rows = (
        db.query(User)
        .filter(
            or_(
                func.lower(User.email).like(pattern),
                func.lower(User.first_name).like(pattern),
                func.lower(User.last_name).like(pattern),
            )
        )
        .order_by(User.email.asc())
        .limit(limit)
        .all()
    )
    results: list[UserSuggestion] = []
    for entry in rows:
        full_name = " ".join(filter(None, [entry.first_name, entry.last_name])) or None
        results.append(UserSuggestion(email=entry.email, name=full_name))
    return results

# FÜr User mit höheren Rechten um Buchu_cancel_bookingngen zu "überbuchen" und die von niedrig priorisierten Usern zu canceln
def _cancel_conflicting_bookings_for_override(
    db: Session,
    room: Room,
    start_time: datetime,
    end_time: datetime,
    acting_user: User,
    ignore_booking_id: UUID | None = None,
) -> None:
    #Prueft ob Rechte vorhanden sind, wenn nicht wird die Fehlermeldung in der Route fuer neue Raumbuchungen ermittelt und zurueckgegeben
    if not _has_override_privileges(acting_user):
        return

    query = (
        db.query(RoomBooking)
        .options(joinedload(RoomBooking.user))
        .filter(RoomBooking.room_id == room.room_id)
        .filter(~RoomBooking.status.in_(CANCELLED_BOOKING_STATES))
        .filter(RoomBooking.start_time < end_time)
        .filter(RoomBooking.end_time > start_time)
        #sperrt Datensaetze um Race-Condition zu vermeiden
        .with_for_update(of=RoomBooking)
    )
    if ignore_booking_id:
        query = query.filter(RoomBooking.booking_id != ignore_booking_id)
    overlapping = query.all()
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

# Hilfsmethode zur Serialisierung eines Bookings
def _booking_to_response(
    booking: RoomBooking,
    participant_status: str | None = None,
    skipped_invites: list[str] | None = None,
) -> RoomBookingOut:
    room_payload = RoomOut.model_validate(booking.room, from_attributes=True)
    invite_payloads = [BookingInviteOut.model_validate(entry, from_attributes=True) for entry in booking.invites]
    return RoomBookingOut(
        booking_id=booking.booking_id,
        room=room_payload,
        start_time=booking.start_time,
        end_time=booking.end_time,
        purpose=booking.purpose,
        description=booking.description,
        group_type=booking.group_type,
        max_participants=booking.max_participants,
        confirmed_participants=booking.confirmed_participants,
        status=booking.status if isinstance(booking.status, str) else booking.status.value,
        invites=invite_payloads,
        owner_id=booking.user_id,
        participant_status=participant_status,
        skipped_invites=skipped_invites or [],
    )


def _participant_status_for_user(booking: RoomBooking, user: User) -> str | None:
    if booking.user_id == user.id:
        return None
    normalized = _normalize_email(user.email)
    for invite in booking.invites:
        if invite.invitee_email == normalized:
            return invite.status
    return None

# Erstellt eine kompakte Invite-DTO inkl. Raum- und Buchungsdaten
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


# Holt eine Einladung anhand des öffentlichen Invite-Codes
def _get_invite_by_code(db: Session, invite_code: UUID) -> RoomBookingInvite | None:
    return (
        db.query(RoomBookingInvite)
        .options(joinedload(RoomBookingInvite.booking).joinedload(RoomBooking.room))
        .filter(RoomBookingInvite.invite_code == invite_code)
        .first()
    )


# Stellt sicher, dass nur der eingeladene Nutzer auf offene Einladungen zugreifen darf
def _ensure_invite_access(invite: RoomBookingInvite, user: User) -> None:
    if invite.invitee_email != _normalize_email(user.email):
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
    _ensure_no_overlap_for_user_student(db, user, start_local, end_local)
    _ensure_student_active_booking_limit(db, user)
    roles = _user_roles(user)
    if "student" in roles and payload.group_type == "course":
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Studierende dürfen keine Kursveranstaltungen buchen.",
        )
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
        max_invites_allowed = room.capacity * MAX_INVITE_FACTOR
        if len(payload.invites) > max_invites_allowed:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                f"Zu viele Einladungen. Maximal erlaubt: {max_invites_allowed} für diesen Raum.",
            )
        normalized_invites, skipped_invites = _validate_invites_for_user(payload.invites, user, db, owner_email)
        booking.invites = normalized_invites
    else:
        skipped_invites = []

    db.add(booking)
    db.flush()
    #_sync_room_status(db, room)
    db.commit()
    db.refresh(booking)

    return _booking_to_response(booking, skipped_invites=skipped_invites)

# Prüfung ob User Rollen mit erweiterte Einsichtsrechte hat (z.B. Student kann nur eigene Buchungen sehen, Admin und Facil. alle!)
def _can_view_all(user: User) -> bool:
    return bool({"admin", "faculty", "prof"} & _user_roles(user))

# Route zum Auflisten der Buchungen
# Filtermöglichkeit gesetzt, muss noch im frontend angepasst werden
@router.get("/", response_model=RoomBookingListResponse)
def list_bookings(
    room_code: str | None = Query(default=None),
    status_filter: str | None = Query(default=None),
    include_invites: bool = Query(
        default=True,
        description="Zeigt neben eigenen Buchungen auch Einladungen an.",
    ),
    session_info: Tuple[str, User] = Depends(require_session),
    db: Session = Depends(get_session),
):
    _, user = session_info
    normalized_email = _normalize_email(user.email)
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

    booking_map: dict[UUID, RoomBookingOut] = {}
    for entry in query.order_by(RoomBooking.start_time.asc()).all():
        booking_map[entry.booking_id] = _booking_to_response(entry)

    if include_invites:
        invite_query = (
            db.query(RoomBookingInvite)
            .join(RoomBooking)
            .join(Room)
            .options(
                joinedload(RoomBookingInvite.booking).joinedload(RoomBooking.room),
                joinedload(RoomBookingInvite.booking).selectinload(RoomBooking.invites),
            )
            .filter(RoomBookingInvite.invitee_email == normalized_email)
            .filter(RoomBookingInvite.status.in_(
                [BOOKING_INVITE_STATUSES["pending"], BOOKING_INVITE_STATUSES["accepted"]]
            ))
        )
        if room_code:
            invite_query = invite_query.filter(Room.code == room_code)
        if status_filter:
            invite_query = invite_query.filter(RoomBooking.status == status_filter)

        for invite in invite_query.all():
            booking = invite.booking
            if booking.booking_id in booking_map:
                continue
            booking_map[booking.booking_id] = _booking_to_response(booking, participant_status=invite.status)

    sorted_bookings = sorted(booking_map.values(), key=lambda entry: entry.start_time)
    return RoomBookingListResponse(bookings=sorted_bookings)


@router.get("/invites", response_model=BookingInviteListResponse)
# Listet alle Einladungen für den eingeloggten Nutzer
def list_invites_for_user(
    session_info: Tuple[str, User] = Depends(require_session),
    db: Session = Depends(get_session),
):
    _, user = session_info
    invites = (
        db.query(RoomBookingInvite)
        .join(RoomBooking)
        .options(joinedload(RoomBookingInvite.booking).joinedload(RoomBooking.room))
        .filter(RoomBookingInvite.invitee_email == _normalize_email(user.email))
        .order_by(RoomBooking.start_time.asc())
        .all()
    )
    return BookingInviteListResponse(invites=[_invite_to_summary(invite) for invite in invites])


@router.get("/invites/{invite_code}", response_model=BookingInviteDetailResponse)
# Liefert Metadaten zu einem Invite-Code (für öffentliche Links)
def get_invite(invite_code: UUID, db: Session = Depends(get_session)):
    invite = _get_invite_by_code(db, invite_code)
    if not invite:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Einladung wurde nicht gefunden.")
    return BookingInviteDetailResponse(invite=_invite_to_summary(invite))


@router.post("/invites/{invite_code}/accept", response_model=BookingInviteSummaryOut)
# Markiert eine Einladung als akzeptiert (nur invitee selbst)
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
# Markiert eine Einladung als abgelehnt (nur invitee selbst)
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


@router.get("/{booking_id}", response_model=RoomBookingOut)
def get_booking_detail(
    booking_id: UUID,
    session_info: Tuple[str, User] = Depends(require_session),
    db: Session = Depends(get_session),
):
    _, user = session_info
    booking = (
        db.query(RoomBooking)
        .options(joinedload(RoomBooking.room), selectinload(RoomBooking.invites))
        .filter(RoomBooking.booking_id == booking_id)
        .first()
    )
    if not booking:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Buchung wurde nicht gefunden.")
    if not _can_view_booking(user, booking):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Du hast keinen Zugriff auf diese Buchung.")
    participant_status = _participant_status_for_user(booking, user)
    return _booking_to_response(booking, participant_status=participant_status)


@router.patch("/{booking_id}", response_model=RoomBookingOut)
def update_booking(
    booking_id: UUID,
    payload: RoomBookingUpdate,
    session_info: Tuple[str, User] = Depends(require_session),
    db: Session = Depends(get_session),
):
    _, user = session_info
    booking = (
        db.query(RoomBooking)
        .options(joinedload(RoomBooking.room), selectinload(RoomBooking.invites))
        .filter(RoomBooking.booking_id == booking_id)
        .first()
    )
    if not booking:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Buchung wurde nicht gefunden.")
    if not _can_edit_booking(user, booking):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Keine Berechtigung zum Bearbeiten.")

    if booking.status in CANCELLED_BOOKING_STATES and not payload.cancel:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Diese Buchung ist bereits beendet.")

    has_changes = False
    room = booking.room

    if payload.cancel:
        _cancel_booking(booking)
        has_changes = True
    else:
        new_start = booking.start_time
        new_end = booking.end_time
        if payload.start_time:
            new_start = _to_local_timezone(payload.start_time)
        if payload.end_time:
            new_end = _to_local_timezone(payload.end_time)
        if payload.start_time or payload.end_time:
            if new_end <= new_start:
                raise HTTPException(status.HTTP_400_BAD_REQUEST, "Endzeit muss nach der Startzeit liegen.")
            now_local = datetime.now(LOCAL_TZ)
            if new_start < now_local:
                raise HTTPException(status.HTTP_400_BAD_REQUEST, "Vergangene Zeiträume können nicht gebucht werden.")
            _ensure_within_hours(db, room, new_start, new_end)
            _cancel_conflicting_bookings_for_override(
                db,
                room,
                new_start,
                new_end,
                user,
                ignore_booking_id=booking.booking_id,
            )
            _ensure_no_overlap(db, room, new_start, new_end, ignore_booking_id=booking.booking_id)
            booking.start_time = new_start
            booking.end_time = new_end
            has_changes = True

        if payload.purpose is not None and payload.purpose.strip() and payload.purpose.strip() != booking.purpose:
            booking.purpose = payload.purpose.strip()
            has_changes = True

        if payload.description is not None and payload.description != booking.description:
            booking.description = payload.description
            has_changes = True

        if payload.group_type and payload.group_type != booking.group_type:
            booking.group_type = payload.group_type
            has_changes = True

        if payload.max_participants is not None:
            guest_slots = max(payload.max_participants, 0)
            new_capacity = guest_slots + 1
            if new_capacity < booking.confirmed_participants:
                raise HTTPException(
                    status.HTTP_400_BAD_REQUEST,
                    "Die neue Teilnehmerzahl liegt unter der bereits bestätigten Teilnahme.",
                )
            _apply_role_limits(user, new_capacity, booking.start_time, booking.end_time, room)
            booking.max_participants = new_capacity
            has_changes = True

    if not has_changes:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Keine Änderungen übermittelt.")

    booking.updated_at = datetime.now(tz=LOCAL_TZ)
    db.commit()
    db.refresh(booking)
    participant_status = _participant_status_for_user(booking, user)
    return _booking_to_response(booking, participant_status=participant_status)


@router.post("/{booking_id}/leave")
def leave_booking(
    booking_id: UUID,
    session_info: Tuple[str, User] = Depends(require_session),
    db: Session = Depends(get_session),
):
    _, user = session_info
    normalized_email = _normalize_email(user.email)
    booking = (
        db.query(RoomBooking)
        .options(selectinload(RoomBooking.invites))
        .filter(RoomBooking.booking_id == booking_id)
        .first()
    )
    if not booking:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Buchung wurde nicht gefunden.")

    invite = next((entry for entry in booking.invites if entry.invitee_email == normalized_email), None)
    if not invite:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Einladung wurde nicht gefunden.")

    if invite.status == BOOKING_INVITE_STATUSES["accepted"]:
        booking.confirmed_participants = max(1, booking.confirmed_participants - 1)
    invite.status = BOOKING_INVITE_STATUSES["cancelled"]
    booking.updated_at = datetime.now(tz=LOCAL_TZ)
    db.commit()
    return {"success": True}
