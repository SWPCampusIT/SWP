from datetime import datetime, time, timedelta
from typing import Tuple, List
from uuid import UUID, uuid4

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload, selectinload

from backend.db.session import get_session
from backend.db.models import BuildingHours, Room, RoomBooking, RoomBookingInvite, User, ProfessorValidation
from backend.app.email.sender import send_email
from backend.app.models import (
    BookingInviteDetailResponse,
    BookingInviteListResponse,
    BookingInviteOut,
    BookingInviteSummaryOut,
    BookingCreateResponse,
    UserSuggestion,
    RoomBookingCreate,
    RoomBookingListResponse,
    RoomBookingOut,
    RoomBookingUpdate,
    RecurringBookingFailure,
    RecurringBookingResult,
    RoomOut,
    BookingInviteAddRequest,
    AddInvitesResult,
    JoinBookingsResponse,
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
    MAX_RECURRENCE_MONTHS,
    RECURRING_PRIVILEGED_ROLES,
)

router = APIRouter()

PRIVILEGED_OVERRIDE_ROLES = {"prof", "faculty", "admin"}
EMAIL_SENDER_NAME = "CampusSpace Team"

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

def _get_series_window(db: Session, recurrence_id: UUID) -> tuple[datetime | None, datetime | None]:
    series_start = (
        db.query(func.min(RoomBooking.start_time))
        .filter(RoomBooking.recurrence_id == recurrence_id)
        .scalar()
    )
    series_end = (
        db.query(func.max(RoomBooking.recurrence_end))
        .filter(RoomBooking.recurrence_id == recurrence_id)
        .scalar()
    )
    return series_start, series_end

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
    def _is_student_domain(email: str) -> bool:
        return email.endswith("@stud.hs-bochum.de")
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
            if _is_hs_domain(target_email):
                raise HTTPException(
                    status.HTTP_400_BAD_REQUEST,
                    "Studierende dürfen keine Professoren/Hochschul-Accounts einladen.",
                )
            if not _is_student_domain(target_email):
                # andere Domains einfach überspringen
                skipped_emails.append(target_email)
                continue
            invitee = db.query(User).filter(User.email == target_email).first()
            if invitee:
                if "student" not in _user_roles(invitee):
                    skipped_emails.append(target_email)
                    continue
                seen_emails.add(target_email)
                normalized_invites.append(_normalize_invite_payload(invite))
            else:
                # Nicht registrierter Student -> überspringen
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


def _display_name(user: User) -> str:
    full_name = " ".join(filter(None, [user.first_name, user.last_name])).strip()
    return full_name or user.email


def _format_local_dt(value: datetime) -> str:
    localized = _to_local_timezone(value)
    return localized.strftime("%d.%m.%Y %H:%M")


def _queue_invite_notification_emails(
    background_tasks: BackgroundTasks,
    invite_events: list[tuple[RoomBooking, RoomBookingInvite]],
    inviter_name: str,
) -> None:
    grouped: dict[tuple[str, str], dict[str, object]] = {}
    for booking, invite in invite_events:
        recurrence_key = str(booking.recurrence_id) if booking.recurrence_id else str(booking.booking_id)
        key = (invite.invitee_email, recurrence_key)
        if key not in grouped:
            grouped[key] = {
                "email": invite.invitee_email,
                "purpose": booking.purpose,
                "room_code": booking.room.code,
                "building_code": booking.room.building_code,
                "start_min": booking.start_time,
                "end_max": booking.end_time,
                "count": 1,
                "is_series": bool(booking.recurrence_id),
            }
            continue
        grouped_entry = grouped[key]
        grouped_entry["count"] = int(grouped_entry["count"]) + 1
        if booking.start_time < grouped_entry["start_min"]:
            grouped_entry["start_min"] = booking.start_time
        if booking.end_time > grouped_entry["end_max"]:
            grouped_entry["end_max"] = booking.end_time

    for payload in grouped.values():
        is_series = bool(payload["is_series"])
        purpose = str(payload["purpose"])
        room_code = str(payload["room_code"])
        building_code = str(payload["building_code"])
        start_label = _format_local_dt(payload["start_min"])
        end_label = _format_local_dt(payload["end_max"])
        term_count = int(payload["count"])

        if is_series:
            subject = "Neue Einladung zu einer Serienbuchung"
            text_body = (
                "Hallo,\n\n"
                f"du wurdest von {inviter_name} zu einer Serienbuchung eingeladen.\n"
                f"Zweck: {purpose}\n"
                f"Raum: {room_code} (Gebaeude {building_code})\n"
                f"Zeitraum: {start_label} bis {end_label}\n"
                f"Anzahl Termine: {term_count}\n\n"
                "Bitte melde dich auf CampusSpace an und gehe zu \"Nachrichten\", "
                "um die Einladung anzunehmen oder abzulehnen.\n\n"
                f"Viele Grüsse\n{EMAIL_SENDER_NAME}"
            )
            html_body = f"""
                <p>Hallo,</p>
                <p>du wurdest von {inviter_name} zu einer <strong>Serienbuchung</strong> eingeladen.</p>
                <p>
                  Zweck: {purpose}<br>
                  Raum: {room_code} (Gebaeude {building_code})<br>
                  Zeitraum: {start_label} bis {end_label}<br>
                  Anzahl Termine: {term_count}
                </p>
                <p>Bitte melde dich auf CampusSpace an und gehe zu <strong>Nachrichten</strong>, um die Einladung anzunehmen oder abzulehnen.</p>
                <p>Viele Grüsse<br>{EMAIL_SENDER_NAME}</p>
            """.strip()
        else:
            subject = "Neue Einladung zu einer Buchung"
            text_body = (
                "Hallo,\n\n"
                f"du wurdest von {inviter_name} zu einer Buchung eingeladen.\n"
                f"Zweck: {purpose}\n"
                f"Raum: {room_code} (Gebaeude {building_code})\n"
                f"Zeit: {start_label} bis {end_label}\n\n"
                "Bitte melde dich auf CampusSpace an und gehe zu \"Nachrichten\", "
                "um die Einladung anzunehmen oder abzulehnen.\n\n"
                f"Viele Grüsse\n{EMAIL_SENDER_NAME}"
            )
            html_body = f"""
                <p>Hallo,</p>
                <p>du wurdest von {inviter_name} zu einer Buchung eingeladen.</p>
                <p>
                  Zweck: {purpose}<br>
                  Raum: {room_code} (Gebaeude {building_code})<br>
                  Zeit: {start_label} bis {end_label}
                </p>
                <p>Bitte melde dich auf CampusSpace an und gehe zu <strong>Nachrichten</strong>, um die Einladung anzunehmen oder abzulehnen.</p>
                <p>Viele Grüsse<br>{EMAIL_SENDER_NAME}</p>
            """.strip()

        background_tasks.add_task(
            send_email,
            subject=subject,
            to_address=str(payload["email"]),
            html_body=html_body,
            text_body=text_body,
        )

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
    recurring_note = None
    if booking.recurrence_id and booking.recurrence_end:
        recurring_note = f"Regelmäßige Buchung bis {booking.recurrence_end.date().isoformat()}"
    invite_payloads: list[BookingInviteOut] = []
    for entry in booking.invites:
        dto = BookingInviteOut.model_validate(entry, from_attributes=True)
        dto.recurrence_id = getattr(booking, "recurrence_id", None)
        dto.recurrence_end = getattr(booking, "recurrence_end", None)
        dto.recurring_note = recurring_note
        invite_payloads.append(dto)
    owner_name = None
    if getattr(booking, "user", None):
        full = " ".join(filter(None, [booking.user.first_name, booking.user.last_name])).strip()
        owner_name = full or booking.user.email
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
        owner_name=owner_name,
        participant_status=participant_status,
        skipped_invites=skipped_invites or [],
        recurrence_id=getattr(booking, "recurrence_id", None),
        recurrence_end=getattr(booking, "recurrence_end", None),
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
    recurring_note = None
    if booking.recurrence_id and booking.recurrence_end:
        recurring_note = f"Regelmäßige Buchung bis {booking.recurrence_end.date().isoformat()}"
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
        recurrence_id=getattr(booking, "recurrence_id", None),
        recurrence_end=getattr(booking, "recurrence_end", None),
        recurring_note=recurring_note,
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
@router.post("/", response_model=BookingCreateResponse, status_code=status.HTTP_201_CREATED)
def create_booking(
    payload: RoomBookingCreate,
    background_tasks: BackgroundTasks,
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

    roles = _user_roles(user)
    if "student" in roles and payload.group_type == "course":
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Studierende dürfen keine Kursveranstaltungen buchen.",
        )
    if payload.recurring and not (RECURRING_PRIVILEGED_ROLES & roles):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Nur berechtigte Rollen dürfen Wiederholungen anlegen.")

    # validate invites once; recreate per booking
    owner_email = user.email.strip().lower()
    if payload.invites:
        max_invites_allowed = room.capacity * MAX_INVITE_FACTOR
        if len(payload.invites) > max_invites_allowed:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                f"Zu viele Einladungen. Maximal erlaubt: {max_invites_allowed} für diesen Raum.",
            )
        normalized_invites, skipped_invites = _validate_invites_for_user(payload.invites, user, db, owner_email)
        invite_blueprints = [
            {"email": inv.invitee_email, "name": inv.invitee_name} for inv in normalized_invites
        ]
    else:
        skipped_invites = []
        invite_blueprints = []

    def _build_booking_instance(start_dt: datetime, end_dt: datetime, attach_invites: bool) -> RoomBooking:
        _ensure_within_hours(db, room, start_dt, end_dt)
        _cancel_conflicting_bookings_for_override(db, room, start_dt, end_dt, user)
        _ensure_no_overlap(db, room, start_dt, end_dt)
        _ensure_no_overlap_for_user_student(db, user, start_dt, end_dt)
        _ensure_student_active_booking_limit(db, user)

        guest_count = max(payload.max_participants, 0)
        total_participants = guest_count + 1
        _apply_role_limits(user, total_participants, start_dt, end_dt, room)

        booking = RoomBooking(
            room=room,
            user_id=user.id,
            start_time=start_dt,
            end_time=end_dt,
            purpose=payload.purpose.strip(),
            description=payload.description,
            group_type=payload.group_type,
            max_participants=total_participants,
            confirmed_participants=1,
            status=BOOKING_STATUSES["confirmed"],
        )
        if payload.recurring:
            booking.recurrence_id = recurrence_id
            booking.recurrence_end = recurrence_end_local
        if attach_invites and invite_blueprints:
            booking.invites = [
                RoomBookingInvite(invitee_email=bp["email"], invitee_name=bp["name"]) for bp in invite_blueprints
            ]
        return booking

    # Einzelbuchung (Standard)
    if not payload.recurring:
        booking = _build_booking_instance(start_local, end_local, attach_invites=True)
        db.add(booking)
        db.flush()
        new_invite_events = [(booking, inv) for inv in booking.invites]
        db.commit()
        db.refresh(booking)
        if new_invite_events:
            _queue_invite_notification_emails(background_tasks, new_invite_events, _display_name(user))
        return BookingCreateResponse(booking=_booking_to_response(booking, skipped_invites=skipped_invites))

    # Wiederholung: wöchentlich bis Enddatum
    if not payload.recurrence_end:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "recurrence_end ist erforderlich für Wiederholungen.")
    recurrence_end_local = _to_local_timezone(payload.recurrence_end)
    if recurrence_end_local <= start_local:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Wiederholungs-Datum muss nach der Startzeit liegen.")
    max_window = start_local + timedelta(days=MAX_RECURRENCE_MONTHS * 31)
    if recurrence_end_local > max_window:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"Wiederholungen sind maximal {MAX_RECURRENCE_MONTHS} Monate erlaubt.",
        )

    recurrence_id = uuid4()
    current_start = start_local
    failures: List[RecurringBookingFailure] = []
    created_bookings: List[RoomBooking] = []

    while current_start <= recurrence_end_local:
        current_end = current_start + (end_local - start_local)
        try:
            booking = _build_booking_instance(current_start, current_end, attach_invites=True)
            db.add(booking)
            created_bookings.append(booking)
        except HTTPException as exc:
            failures.append(
                RecurringBookingFailure(
                    start_time=current_start,
                    end_time=current_end,
                    reason=exc.detail if isinstance(exc.detail, str) else str(exc.detail),
                )
            )
        current_start = current_start + timedelta(days=7)

    if not created_bookings:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Keine der wiederholten Buchungen konnte angelegt werden.")

    db.flush()
    new_invite_events = [(booking, inv) for booking in created_bookings for inv in booking.invites]
    db.commit()
    for b in created_bookings:
        db.refresh(b)
    if new_invite_events:
        _queue_invite_notification_emails(background_tasks, new_invite_events, _display_name(user))

    result = RecurringBookingResult(
        bookings=[_booking_to_response(b, skipped_invites=skipped_invites) for b in created_bookings],
        failures=failures,
    )
    return BookingCreateResponse(recurring_result=result)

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
    public_only: bool = Query(
        default=False,
        description="Nur öffentliche Lerngruppen laden (ohne Besitzer-Filter).",
    ),
    session_info: Tuple[str, User] = Depends(require_session),
    db: Session = Depends(get_session),
):
    _, user = session_info
    normalized_email = _normalize_email(user.email)
    query = (
        db.query(RoomBooking)
        .join(Room)
        .options(joinedload(RoomBooking.room), selectinload(RoomBooking.invites), joinedload(RoomBooking.user))
    )

    if public_only:
        query = query.filter(RoomBooking.group_type == "public")
    elif not _can_view_all(user):
        query = query.filter(RoomBooking.user_id == user.id)

    if room_code:
        query = query.filter(Room.code == room_code)

    if status_filter:
        query = query.filter(RoomBooking.status == status_filter)

    booking_map: dict[UUID, RoomBookingOut] = {}
    for entry in query.order_by(RoomBooking.start_time.asc()).all():
        booking_map[entry.booking_id] = _booking_to_response(entry)

    if include_invites and not public_only:
        invite_query = (
            db.query(RoomBookingInvite)
            .join(RoomBooking)
            .join(Room)
            .options(
                joinedload(RoomBookingInvite.booking).joinedload(RoomBooking.room),
                joinedload(RoomBookingInvite.booking).selectinload(RoomBooking.invites),
                joinedload(RoomBookingInvite.booking).joinedload(RoomBooking.user),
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
            participant_state = invite.status
            booking_map[booking.booking_id] = _booking_to_response(booking, participant_status=participant_state)

    # Nur künftige öffentliche Lerngruppen, falls public_only aktiviert ist
    if public_only:
        now_local = datetime.now(tz=LOCAL_TZ)
        booking_map = {
            k: v
            for k, v in booking_map.items()
            if v.group_type == "public"
            and v.status not in CANCELLED_BOOKING_STATES
            and _to_local_timezone(v.end_time) > now_local
        }
        # Teilnehmerstatus für den Aufrufer ergänzen (pending/accepted)
        if booking_map:
            invite_states = (
                db.query(RoomBookingInvite)
                .join(RoomBooking)
                .filter(RoomBookingInvite.invitee_email == normalized_email)
                .filter(RoomBookingInvite.status.in_(
                    [BOOKING_INVITE_STATUSES["pending"], BOOKING_INVITE_STATUSES["accepted"]]
                ))
                .filter(RoomBooking.booking_id.in_(booking_map.keys()))
                .all()
            )
            for inv in invite_states:
                if inv.booking_id in booking_map:
                    dto = booking_map[inv.booking_id]
                    dto.participant_status = inv.status
                    booking_map[inv.booking_id] = dto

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
        .filter(RoomBookingInvite.status != BOOKING_INVITE_STATUSES["cancelled"])
        .order_by(RoomBooking.start_time.asc())
        .all()
    )

    grouped: dict[str, RoomBookingInvite] = {}
    for invite in invites:
        recurrence_id = invite.booking.recurrence_id
        key = f"{recurrence_id}-{invite.invitee_email}" if recurrence_id else f"{invite.invite_id}"
        if key not in grouped:
            grouped[key] = invite
        else:
            existing = grouped[key]
            if invite.booking.start_time < existing.booking.start_time:
                grouped[key] = invite

    return BookingInviteListResponse(invites=[_invite_to_summary(inv) for inv in grouped.values()])


@router.get("/invites/{invite_code}", response_model=BookingInviteDetailResponse)
# Liefert Metadaten zu einem Invite-Code (für öffentliche Links)
def get_invite(invite_code: UUID, db: Session = Depends(get_session)):
    invite = _get_invite_by_code(db, invite_code)
    if not invite:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Einladung wurde nicht gefunden oder ist bereits storniert.")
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

    target_email = _normalize_email(user.email)
    series_invites = [invite]
    now_local = datetime.now(tz=LOCAL_TZ)
    if invite.booking.recurrence_id:
        series_invites = (
            db.query(RoomBookingInvite)
            .join(RoomBooking)
            .options(joinedload(RoomBookingInvite.booking))
            .filter(RoomBooking.recurrence_id == invite.booking.recurrence_id)
            .filter(RoomBookingInvite.invitee_email == target_email)
            .filter(RoomBookingInvite.status == BOOKING_INVITE_STATUSES["pending"])
            .all()
        )

    for inv in series_invites:
        booking = inv.booking
        # Vergangene Termine nicht mehr annehmen, stattdessen als storniert markieren
        if _to_local_timezone(booking.end_time) <= now_local:
            inv.status = BOOKING_INVITE_STATUSES["cancelled"]
            continue
        if booking.status in CANCELLED_BOOKING_STATES:
            inv.status = BOOKING_INVITE_STATUSES["cancelled"]
            continue
        if booking.confirmed_participants >= booking.max_participants:
            inv.status = BOOKING_INVITE_STATUSES["cancelled"]
            continue
        inv.status = BOOKING_INVITE_STATUSES["accepted"]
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

    target_email = _normalize_email(user.email)
    series_invites = [invite]
    if invite.booking.recurrence_id:
        series_invites = (
            db.query(RoomBookingInvite)
            .join(RoomBooking)
            .options(joinedload(RoomBookingInvite.booking))
            .filter(RoomBooking.recurrence_id == invite.booking.recurrence_id)
            .filter(RoomBookingInvite.invitee_email == target_email)
            .filter(RoomBookingInvite.status != BOOKING_INVITE_STATUSES["cancelled"])
            .all()
        )

    for inv in series_invites:
        if inv.status == BOOKING_INVITE_STATUSES["accepted"]:
            inv.booking.confirmed_participants = max(1, inv.booking.confirmed_participants - 1)
        inv.status = BOOKING_INVITE_STATUSES["cancelled"]
        inv.booking.updated_at = datetime.now(tz=LOCAL_TZ)

    db.commit()
    db.refresh(invite)
    return _invite_to_summary(invite)


@router.post("/{booking_id}/invites", response_model=AddInvitesResult)
def add_invites_to_booking(
    booking_id: UUID,
    payload: BookingInviteAddRequest,
    background_tasks: BackgroundTasks,
    session_info: Tuple[str, User] = Depends(require_session),
    db: Session = Depends(get_session),
):
    _, user = session_info
    booking = (
        db.query(RoomBooking)
        .options(selectinload(RoomBooking.invites), joinedload(RoomBooking.room), joinedload(RoomBooking.user))
        .filter(RoomBooking.booking_id == booking_id)
        .first()
    )
    if not booking:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Buchung wurde nicht gefunden.")
    if booking.user_id != user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Nur der Organisator kann Einladungen hinzufügen.")
    if booking.status in CANCELLED_BOOKING_STATES:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Buchung ist bereits storniert.")
    now_local = datetime.now(tz=LOCAL_TZ)
    # Einzeltermine in der Vergangenheit dürfen nicht mehr geändert werden.
    if booking.end_time <= now_local and not (payload.apply_to_series and booking.recurrence_id):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Vergangene Buchungen können nicht mehr geändert werden.")
    if not payload.invites:
        return AddInvitesResult(bookings=[_booking_to_response(booking)], failures=[], skipped_invites=[])

    # valide und vorbereiten
    owner_email = _normalize_email(user.email)
    normalized_invites, skipped_initial = _validate_invites_for_user(payload.invites, user, db, owner_email)
    if not normalized_invites and skipped_initial:
        is_student = "student" in _user_roles(user)
        hs_skipped = any(email.endswith("@hs-bochum.de") for email in skipped_initial)
        if is_student and hs_skipped:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                "Studierende dürfen keine Professoren/Hochschul-Accounts einladen.",
            )
    if not normalized_invites:
        return AddInvitesResult(bookings=[_booking_to_response(booking, skipped_invites=skipped_initial)], failures=[], skipped_invites=skipped_initial)

    def _active_invite_count(b: RoomBooking) -> int:
        return len([inv for inv in b.invites if inv.status != BOOKING_INVITE_STATUSES["cancelled"]])

    def _add_invites_to_booking(target: RoomBooking):
        existing_emails = {inv.invitee_email.lower() for inv in target.invites if inv.status != BOOKING_INVITE_STATUSES["cancelled"]}
        new_invites = []
        for inv in normalized_invites:
            email = _normalize_email(inv.invitee_email)
            if email in existing_emails:
                continue
            new_invites.append(
                RoomBookingInvite(invitee_email=email, invitee_name=inv.invitee_name)
            )
            existing_emails.add(email)
        if not new_invites:
            return False, []
        # Vorab-Hard-Limits prüfen, damit eine klare Fehlermeldung möglich ist
        if _active_invite_count(target) + len(new_invites) > target.room.capacity * MAX_INVITE_FACTOR:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                "Zu viele Einladungen für diesen Raum (Limit nach MAX_INVITE_FACTOR überschritten).",
            )
        if target.confirmed_participants + _active_invite_count(target) + len(new_invites) > target.max_participants:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                "Teilnehmerzahl überschreitet die Raumkapazität.",
            )
        # Kapazität prüfen: confirmed + aktive + neue
        target.invites.extend(new_invites)
        target.updated_at = datetime.now(tz=LOCAL_TZ)
        return True, new_invites

    # Serien zwingend nur komplett behandeln
    if booking.recurrence_id and not payload.apply_to_series:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Einladungen für Serien bitte auf alle Termine anwenden.")

    updated_bookings: list[RoomBooking] = []
    new_invite_events: list[tuple[RoomBooking, RoomBookingInvite]] = []
    failures: list[RecurringBookingFailure] = []
    if payload.apply_to_series and booking.recurrence_id:
        siblings = (
            db.query(RoomBooking)
            .options(selectinload(RoomBooking.invites), joinedload(RoomBooking.room), joinedload(RoomBooking.user))
            .filter(RoomBooking.recurrence_id == booking.recurrence_id)
            .filter(~RoomBooking.status.in_(CANCELLED_BOOKING_STATES))
            .all()
        )
        for sibling in siblings:
            # Vergangene Termine überspringen
            if sibling.end_time <= now_local:
                continue
            ok, added_invites = _add_invites_to_booking(sibling)
            if ok:
                updated_bookings.append(sibling)
                new_invite_events.extend((sibling, invite) for invite in added_invites)
            else:
                failures.append(
                    RecurringBookingFailure(
                        start_time=sibling.start_time,
                        end_time=sibling.end_time,
                        reason="Kapazität überschritten oder Einladung bereits vorhanden.",
                    )
                )
    else:
        try:
            ok, added_invites = _add_invites_to_booking(booking)
        except HTTPException:
            # Single-Booking: leere Liste -> kein commit, Fehler durchreichen
            raise
        if not ok:
            # Keine neuen Invites (Duplikate/skip) -> einfach Result mit skipped zurückgeben
            return AddInvitesResult(bookings=[_booking_to_response(booking, skipped_invites=skipped_initial)], failures=[], skipped_invites=skipped_initial)
        updated_bookings.append(booking)
        new_invite_events.extend((booking, invite) for invite in added_invites)

    if not updated_bookings:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Keine künftigen Termine zum Einladen gefunden.")

    db.commit()
    for b in updated_bookings:
        db.refresh(b)
    if new_invite_events:
        _queue_invite_notification_emails(background_tasks, new_invite_events, _display_name(user))

    skipped = list({*skipped_initial})
    responses = [_booking_to_response(b, skipped_invites=skipped) for b in updated_bookings]
    return AddInvitesResult(bookings=responses, failures=failures, skipped_invites=skipped)


@router.get("/{booking_id}", response_model=RoomBookingOut)
def get_booking_detail(
    booking_id: UUID,
    session_info: Tuple[str, User] = Depends(require_session),
    db: Session = Depends(get_session),
):
    _, user = session_info
    booking = (
        db.query(RoomBooking)
        .options(joinedload(RoomBooking.room), selectinload(RoomBooking.invites), joinedload(RoomBooking.user))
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
    now_local = datetime.now(tz=LOCAL_TZ)
    booking_end_local = _to_local_timezone(booking.end_time)

    if payload.cancel:
        if booking_end_local < now_local and not payload.cancel_series:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Vergangene Buchungen koennen nicht mehr storniert werden.")
        if payload.cancel_series and booking.recurrence_id:
            series = (
                db.query(RoomBooking)
                .filter(RoomBooking.recurrence_id == booking.recurrence_id)
                .filter(~RoomBooking.status.in_(CANCELLED_BOOKING_STATES))
                .all()
            )
            for entry in series:
                if _to_local_timezone(entry.end_time) < now_local:
                    continue
                _cancel_booking(entry)
            has_changes = True
        else:
            _cancel_booking(booking)
            has_changes = True
    else:
        if booking_end_local < now_local:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Vergangene Buchungen koennen nicht mehr bearbeitet werden.")

        if payload.apply_to_series and booking.recurrence_id:
            base_start = _to_local_timezone(booking.start_time)
            base_end = _to_local_timezone(booking.end_time)
            new_start = _to_local_timezone(payload.start_time) if payload.start_time else base_start
            new_end = _to_local_timezone(payload.end_time) if payload.end_time else base_end

            if new_end <= new_start:
                raise HTTPException(status.HTTP_400_BAD_REQUEST, "Endzeit muss nach der Startzeit liegen.")

            series_start_raw, _ = _get_series_window(db, booking.recurrence_id)
            series_start_local = _to_local_timezone(series_start_raw) if series_start_raw else base_start
            series_end_local = _to_local_timezone(booking.recurrence_end) if booking.recurrence_end else None
            if not series_end_local:
                raise HTTPException(status.HTTP_400_BAD_REQUEST, "recurrence_end ist erforderlich fuer Wiederholungen.")

            start_offset = new_start - base_start if payload.start_time else timedelta(0)
            duration = new_end - new_start

            series_entries = (
                db.query(RoomBooking)
                .options(joinedload(RoomBooking.room), selectinload(RoomBooking.invites))
                .filter(RoomBooking.recurrence_id == booking.recurrence_id)
                .all()
            )

            updated_entries: list[RoomBooking] = []
            for entry in series_entries:
                entry_end_local = _to_local_timezone(entry.end_time)
                if entry_end_local < now_local or entry.status in CANCELLED_BOOKING_STATES:
                    continue

                entry_start_local = _to_local_timezone(entry.start_time)
                target_start = entry_start_local + start_offset if payload.start_time else entry_start_local
                target_end = target_start + duration if (payload.start_time or payload.end_time) else entry_end_local

                if payload.start_time or payload.end_time:
                    if target_end <= target_start:
                        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Endzeit muss nach der Startzeit liegen.")
                    if target_start < now_local:
                        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Vergangene Zeitraeume koennen nicht gebucht werden.")
                    if target_start > series_end_local:
                        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Termin liegt nach dem Serienende.")
                    _ensure_within_hours(db, entry.room, target_start, target_end)
                    _cancel_conflicting_bookings_for_override(
                        db,
                        entry.room,
                        target_start,
                        target_end,
                        user,
                        ignore_booking_id=entry.booking_id,
                    )
                    _ensure_no_overlap(db, entry.room, target_start, target_end, ignore_booking_id=entry.booking_id)
                    entry.start_time = target_start
                    entry.end_time = target_end
                    has_changes = True

                if payload.purpose is not None and payload.purpose.strip() and payload.purpose.strip() != entry.purpose:
                    entry.purpose = payload.purpose.strip()
                    has_changes = True

                if payload.description is not None and payload.description != entry.description:
                    entry.description = payload.description
                    has_changes = True

                if payload.group_type and payload.group_type != entry.group_type:
                    entry.group_type = payload.group_type
                    has_changes = True

                if payload.max_participants is not None:
                    guest_slots = max(payload.max_participants, 0)
                    new_capacity = guest_slots + 1
                    if new_capacity < entry.confirmed_participants:
                        raise HTTPException(
                            status.HTTP_400_BAD_REQUEST,
                            "Die neue Teilnehmerzahl liegt unter der bereits bestaetigten Teilnahme.",
                        )
                    _apply_role_limits(user, new_capacity, entry.start_time, entry.end_time, entry.room)
                    entry.max_participants = new_capacity
                    has_changes = True

                entry.updated_at = datetime.now(tz=LOCAL_TZ)
                updated_entries.append(entry)

            if payload.add_date:
                target_date_local = _to_local_timezone(payload.add_date)
                target_start = base_start.replace(
                    year=target_date_local.year,
                    month=target_date_local.month,
                    day=target_date_local.day,
                )
                target_end = target_start + duration
                if target_start < now_local:
                    raise HTTPException(status.HTTP_400_BAD_REQUEST, "Vergangene Zeitraeume koennen nicht gebucht werden.")
                if target_start > series_end_local:
                    raise HTTPException(status.HTTP_400_BAD_REQUEST, "Termin liegt nach dem Serienende.")
                if target_start.isoweekday() != series_start_local.isoweekday():
                    raise HTTPException(
                        status.HTTP_400_BAD_REQUEST,
                        "Neue Termine muessen auf den gleichen Wochentag fallen.",
                    )
                existing = (
                    db.query(RoomBooking)
                    .filter(RoomBooking.recurrence_id == booking.recurrence_id)
                    .filter(RoomBooking.start_time == target_start)
                    .first()
                )
                if existing:
                    if existing.status in CANCELLED_BOOKING_STATES:
                        db.delete(existing)
                        db.flush()
                    else:
                        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Dieser Termin existiert bereits in der Serie.")

                invite_templates: dict[str, str | None] = {}
                accepted_emails: set[str] = set()
                for entry in series_entries:
                    for inv in entry.invites:
                        email = inv.invitee_email
                        if email not in invite_templates:
                            invite_templates[email] = inv.invitee_name
                        if inv.status == BOOKING_INVITE_STATUSES["accepted"]:
                            accepted_emails.add(email)

                _ensure_within_hours(db, room, target_start, target_end)
                _cancel_conflicting_bookings_for_override(db, room, target_start, target_end, user)
                _ensure_no_overlap(db, room, target_start, target_end)
                _ensure_no_overlap_for_user_student(db, user, target_start, target_end)
                _ensure_student_active_booking_limit(db, user)
                _apply_role_limits(user, booking.max_participants, target_start, target_end, room)

                booking_invites = []
                confirmed_count = 1
                for email, name in invite_templates.items():
                    status_value = BOOKING_INVITE_STATUSES["accepted"] if email in accepted_emails else BOOKING_INVITE_STATUSES["pending"]
                    if status_value == BOOKING_INVITE_STATUSES["accepted"]:
                        confirmed_count += 1
                    booking_invites.append(
                        RoomBookingInvite(
                            invitee_email=email,
                            invitee_name=name,
                            status=status_value,
                        )
                    )

                if confirmed_count > booking.max_participants:
                    raise HTTPException(
                        status.HTTP_400_BAD_REQUEST,
                        "Teilnehmerzahl ueberschreitet die Raumkapazitaet.",
                    )

                new_booking = RoomBooking(
                    room=room,
                    user_id=user.id,
                    start_time=target_start,
                    end_time=target_end,
                    purpose=booking.purpose,
                    description=booking.description,
                    group_type=booking.group_type,
                    max_participants=booking.max_participants,
                    confirmed_participants=confirmed_count,
                    status=BOOKING_STATUSES["confirmed"],
                    recurrence_id=booking.recurrence_id,
                    recurrence_end=booking.recurrence_end,
                )
                if booking_invites:
                    new_booking.invites = booking_invites
                db.add(new_booking)
                has_changes = True

            if not updated_entries and not payload.add_date:
                raise HTTPException(status.HTTP_400_BAD_REQUEST, "Keine kuenftigen Termine zum Bearbeiten gefunden.")
        else:
            if booking.recurrence_id and (payload.start_time or payload.end_time or payload.add_date):
                raise HTTPException(
                    status.HTTP_400_BAD_REQUEST,
                    "Zeitaenderungen fuer Serien sind nur fuer die gesamte Serie moeglich.",
                )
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
                    raise HTTPException(status.HTTP_400_BAD_REQUEST, "Vergangene Zeitraeume koennen nicht gebucht werden.")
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
                        "Die neue Teilnehmerzahl liegt unter der bereits bestaetigten Teilnahme.",
                    )
                _apply_role_limits(user, new_capacity, booking.start_time, booking.end_time, room)
                booking.max_participants = new_capacity
                has_changes = True

    if not has_changes:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Keine Aenderungen uebermittelt.")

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

    invite = next(
        (
            entry
            for entry in booking.invites
            if entry.invitee_email == normalized_email and entry.status != BOOKING_INVITE_STATUSES["cancelled"]
        ),
        None,
    )
    if not invite:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Einladung wurde nicht gefunden.")

    # Keine Stornierung von Einladungen in der Vergangenheit zulassen
    now_local = datetime.now(tz=LOCAL_TZ)
    if _to_local_timezone(booking.end_time) < now_local:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Vergangene Buchungen können nicht mehr storniert werden.")

    if invite.status == BOOKING_INVITE_STATUSES["accepted"]:
        booking.confirmed_participants = max(1, booking.confirmed_participants - 1)
    invite.status = BOOKING_INVITE_STATUSES["cancelled"]
    booking.updated_at = datetime.now(tz=LOCAL_TZ)
    db.commit()
    return {"success": True}


@router.post("/{booking_id}/join", response_model=JoinBookingsResponse)
def join_public_booking(
    booking_id: UUID,
    session_info: Tuple[str, User] = Depends(require_session),
    db: Session = Depends(get_session),
):
    _, user = session_info
    roles = _user_roles(user)
    normalized_email = _normalize_email(user.email)
    booking = (
        db.query(RoomBooking)
        .options(selectinload(RoomBooking.invites), joinedload(RoomBooking.room), joinedload(RoomBooking.user))
        .filter(RoomBooking.booking_id == booking_id)
        .first()
    )
    if not booking:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Buchung wurde nicht gefunden.")
    if booking.group_type != "public":
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Beitritt ist nur für Lerngruppen möglich.")
    if booking.user_id == user.id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Du bist Organisator dieser Lerngruppe.")
    if booking.status in CANCELLED_BOOKING_STATES:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Diese Lerngruppe ist nicht mehr aktiv.")

    now_local = datetime.now(tz=LOCAL_TZ)

    # Bereits beigetreten? Dann klarer Fehler
    now_local = datetime.now(tz=LOCAL_TZ)
    accepted_filter = (
        db.query(RoomBookingInvite)
        .join(RoomBooking)
        .filter(RoomBookingInvite.invitee_email == normalized_email)
        .filter(RoomBookingInvite.status == BOOKING_INVITE_STATUSES["accepted"])
        .filter(~RoomBooking.status.in_(CANCELLED_BOOKING_STATES))
        .filter(RoomBooking.end_time > now_local)
    )
    if booking.recurrence_id:
        accepted_filter = accepted_filter.filter(RoomBooking.recurrence_id == booking.recurrence_id)
    else:
        accepted_filter = accepted_filter.filter(RoomBooking.booking_id == booking.booking_id)
    if accepted_filter.first():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Du bist dieser Lerngruppe bereits beigetreten.")

    # Alle relevanten Termine (für Serien alle aktiven)
    target_bookings = [booking]
    if booking.recurrence_id:
        target_bookings = (
          db.query(RoomBooking)
          .options(selectinload(RoomBooking.invites), joinedload(RoomBooking.room), joinedload(RoomBooking.user))
          .filter(RoomBooking.recurrence_id == booking.recurrence_id)
          .filter(~RoomBooking.status.in_(CANCELLED_BOOKING_STATES))
          .all()
        )

    updated: list[RoomBooking] = []
    for entry in target_bookings:
        # Vergangene Termine überspringen
        if _to_local_timezone(entry.end_time) < now_local:
            continue
        # Overlap/Limit nur für Studierende prüfen
        if "student" in roles:
            _ensure_no_overlap_for_user_student(db, user, _to_local_timezone(entry.start_time), _to_local_timezone(entry.end_time))
            _ensure_student_active_booking_limit(db, user)

        # Prüfen, ob bereits eingeladen/teilnehmend (egal welcher Status)
        existing_invite = next((inv for inv in entry.invites if inv.invitee_email == normalized_email), None)
        if existing_invite and existing_invite.status == BOOKING_INVITE_STATUSES["accepted"]:
            updated.append(entry)
            continue

        # Kapazität prüfen
        if entry.confirmed_participants >= entry.max_participants:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Kapazität erreicht. Beitritt nicht möglich.")

        if existing_invite:
            # Pending oder cancelled -> reaktivieren
            if existing_invite.status in (
                BOOKING_INVITE_STATUSES["pending"],
                BOOKING_INVITE_STATUSES["cancelled"],
            ):
                existing_invite.status = BOOKING_INVITE_STATUSES["accepted"]
                entry.confirmed_participants += 1
                entry.updated_at = datetime.now(tz=LOCAL_TZ)
                updated.append(entry)
                continue

        # Neue Einladung direkt als akzeptiert anlegen
        new_invite = RoomBookingInvite(
            invitee_email=normalized_email,
            invitee_name=None,
            status=BOOKING_INVITE_STATUSES["accepted"],
        )
        entry.invites.append(new_invite)
        entry.confirmed_participants += 1
        entry.updated_at = datetime.now(tz=LOCAL_TZ)
        updated.append(entry)

    if not updated:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Keine aktiven Termine zum Beitreten gefunden.")

    db.commit()
    for b in updated:
        db.refresh(b)

    responses = [_booking_to_response(b, participant_status="accepted") for b in updated]
    return JoinBookingsResponse(bookings=responses)
