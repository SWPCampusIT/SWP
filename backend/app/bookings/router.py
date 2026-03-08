import csv
from datetime import datetime, timedelta
from io import StringIO
from typing import Tuple, List
from uuid import UUID, uuid4

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from fastapi.responses import Response
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload, selectinload

from backend.db.session import get_session
from backend.db.models import Room, RoomBooking, RoomBookingInvite, User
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
    AddInvitesResult,
    BookingInviteAddRequest,
    JoinBookingsResponse,
)
from backend.app.auth.router import require_session
from backend.app.auth.permissions import require_roles
from backend.app.bookings.policy import BookingPolicy
from backend.app.constants import (
    BOOKING_INVITE_STATUSES,
    BOOKING_STATUSES,
    CANCELLED_BOOKING_STATES,
    LOCAL_TZ,
    MAX_RECURRENCE_MONTHS,
)

# New imports from refactored modules
from backend.app.bookings.utils import (
    to_local_timezone,
    normalize_email,
    display_name,
    get_series_window,
    get_invite_by_code,
    cancel_booking,
)
from backend.app.bookings.notifications import (
    queue_booking_cancellation_notification_emails,
    queue_invite_notification_emails,
)
from backend.app.bookings.validation import (
    ensure_room_bookable,
    ensure_within_hours,
    ensure_no_overlap,
    process_invites,
    ensure_invite_access,
)
from backend.app.bookings.mappers import (
    booking_to_response,
    invite_to_summary,
    participant_status_for_user,
)

router = APIRouter()


def _booking_export_rows(entries: list[RoomBooking]) -> list[list[str]]:
    rows: list[list[str]] = []
    for booking in entries:
        owner_name = " ".join(
            part for part in [booking.user.first_name if booking.user else None, booking.user.last_name if booking.user else None] if part
        ).strip()
        pending_invites = len([inv for inv in booking.invites if inv.status == BOOKING_INVITE_STATUSES["pending"]])
        rows.append([
            str(booking.booking_id),
            booking.room.code,
            booking.room.name or "",
            booking.room.building_code,
            str(booking.room.floor),
            booking.start_time.astimezone(LOCAL_TZ).strftime("%d.%m.%Y %H:%M"),
            booking.end_time.astimezone(LOCAL_TZ).strftime("%d.%m.%Y %H:%M"),
            booking.purpose or "",
            booking.group_type or "",
            booking.status or "",
            booking.user.email if booking.user else "",
            owner_name,
            str(booking.max_participants),
            str(booking.confirmed_participants),
            str(pending_invites),
            str(booking.recurrence_id) if booking.recurrence_id else "",
            booking.recurrence_end.astimezone(LOCAL_TZ).strftime("%d.%m.%Y %H:%M") if booking.recurrence_end else "",
        ])
    return rows


def _as_excel_xml(headers: list[str], rows: list[list[str]]) -> str:
    def esc(value: str) -> str:
        return (
            value.replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;")
            .replace('"', "&quot;")
            .replace("'", "&apos;")
        )

    xml_rows: list[str] = []
    xml_rows.append("<Row>" + "".join(f"<Cell><Data ss:Type=\"String\">{esc(col)}</Data></Cell>" for col in headers) + "</Row>")
    for row in rows:
        xml_rows.append("<Row>" + "".join(f"<Cell><Data ss:Type=\"String\">{esc(str(col))}</Data></Cell>" for col in row) + "</Row>")

    return (
        "<?xml version=\"1.0\"?>"
        "<?mso-application progid=\"Excel.Sheet\"?>"
        "<Workbook xmlns=\"urn:schemas-microsoft-com:office:spreadsheet\" "
        "xmlns:o=\"urn:schemas-microsoft-com:office:office\" "
        "xmlns:x=\"urn:schemas-microsoft-com:office:excel\" "
        "xmlns:ss=\"urn:schemas-microsoft-com:office:spreadsheet\">"
        "<Worksheet ss:Name=\"Buchungen\">"
        "<Table>"
        + "".join(xml_rows)
        + "</Table>"
        "</Worksheet>"
        "</Workbook>"
    )


def _count_active_booking_units(db: Session, user_id: int, now_local: datetime) -> int:
    active_rows = (
        db.query(RoomBooking.recurrence_id)
        .filter(RoomBooking.user_id == user_id)
        .filter(~RoomBooking.status.in_(CANCELLED_BOOKING_STATES))
        .filter(RoomBooking.end_time > now_local)
        .all()
    )

    series_ids: set[UUID] = set()
    single_count = 0
    for recurrence_id, in active_rows:
        if recurrence_id is None:
            single_count += 1
        else:
            series_ids.add(recurrence_id)

    return single_count + len(series_ids)


def _capacity_limit_for_policy(policy: BookingPolicy, room_capacity: int) -> int:
    if policy.can_exceed_room_capacity:
        return room_capacity * policy.invite_capacity_factor
    return room_capacity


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


# Route zum Erstellen neuer Buchungen inklusive optionaler Einladungen.
@router.post("/", response_model=BookingCreateResponse, status_code=status.HTTP_201_CREATED)
def create_booking(
    payload: RoomBookingCreate,
    background_tasks: BackgroundTasks,
    session_info: Tuple[str, User] = Depends(require_session),
    db: Session = Depends(get_session),
):
    _, user = session_info
    policy = BookingPolicy(user)
    
    room = db.query(Room).filter(Room.code == payload.room_code).first()
    if not room:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Der angegebene Raum existiert nicht.")
    #sicherstellen das der Raum überhaupt buchbar ist
    ensure_room_bookable(room, policy)

    start_local = to_local_timezone(payload.start_time)
    end_local = to_local_timezone(payload.end_time)

    if end_local <= start_local:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Endzeit muss nach der Startzeit liegen.")
    now_local = datetime.now(LOCAL_TZ)
    if start_local < now_local:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Vergangene Zeiträume können nicht mehr gebucht werden.",
        )

    # General Policy Validation
    policy.validate_request(start_local, end_local, group_type=payload.group_type)
    
    if payload.recurring and not policy.can_recur:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Nur berechtigte Rollen dürfen Wiederholungen anlegen.")

    current_active_units = _count_active_booking_units(db, user.id, now_local)
    requested_units = 1
    policy.check_active_limit(current_active_units + requested_units)

    # validate invites once; recreate per booking
    owner_email = user.email.strip().lower()
    skipped_invites = []
    invite_blueprints = []
    overridden_entries_for_notification: list[RoomBooking] = []

    if payload.invites:
        max_invites_allowed = _capacity_limit_for_policy(policy, room.capacity)
        if len(payload.invites) > max_invites_allowed:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                f"Zu viele Einladungen. Maximal erlaubt: {max_invites_allowed} für diesen Raum.",
            )
        normalized_invites, skipped_invites = process_invites(payload.invites, policy, db, owner_email)
        invite_blueprints = [
            {"email": inv.invitee_email, "name": inv.invitee_name} for inv in normalized_invites
        ]

    def _build_booking_instance(start_dt: datetime, end_dt: datetime, attach_invites: bool) -> RoomBooking:
        ensure_within_hours(db, room, start_dt, end_dt)
        
        # 1. Check Room Overlap & Override Permissions
        conflicts = ensure_no_overlap(db, room, start_dt, end_dt)
        for conflict in conflicts:
            if not policy.can_override(conflict.user):
                raise HTTPException(
                    status.HTTP_409_CONFLICT,
                    "Der Raum ist in diesem Zeitraum bereits belegt.",
                )
            if conflict.user_id != user.id:
                overridden_entries_for_notification.append(conflict)
            cancel_booking(conflict)
        
        if conflicts:
            db.flush()

        # 2. Check User Parallel Booking (Studierende duerfen nicht parallel buchen)
        if policy.priority < 20: # Student threshold
            parallel_booking = (
                db.query(RoomBooking)
                .filter(RoomBooking.user_id == user.id)
                .filter(~RoomBooking.status.in_(CANCELLED_BOOKING_STATES))
                .filter(RoomBooking.start_time < end_dt)
                .filter(RoomBooking.end_time > start_dt)
                .first()
            )
            if parallel_booking:
                raise HTTPException(
                    status.HTTP_409_CONFLICT,
                    "Du hast in diesem Zeitraum bereits eine andere Buchung.",
                )

        guest_count = max(payload.max_participants, 0)
        total_participants = guest_count + 1

        allowed_capacity = _capacity_limit_for_policy(policy, room.capacity)
        if total_participants > allowed_capacity:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                f"Teilnehmerzahl überschreitet das Limit ({allowed_capacity}).",
            )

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
        if overridden_entries_for_notification:
            queue_booking_cancellation_notification_emails(
                background_tasks,
                overridden_entries_for_notification,
                cancelled_by_name=display_name(user),
                actor_user_id=user.id,
            )
        if new_invite_events:
            queue_invite_notification_emails(background_tasks, new_invite_events, display_name(user))
        return BookingCreateResponse(booking=booking_to_response(booking, skipped_invites=skipped_invites))

    # Wiederholung: wöchentlich bis Enddatum
    if not payload.recurrence_end:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "recurrence_end ist erforderlich für Wiederholungen.")
    recurrence_end_local = to_local_timezone(payload.recurrence_end)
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
    skipped_conflict_weeks = 0

    while current_start <= recurrence_end_local:
        current_end = current_start + (end_local - start_local)
        try:
            booking = _build_booking_instance(current_start, current_end, attach_invites=True)
            db.add(booking)
            created_bookings.append(booking)
        except HTTPException as exc:
            if exc.status_code == status.HTTP_409_CONFLICT:
                skipped_conflict_weeks += 1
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

    # Wenn Termine wegen Konflikten (Override nicht erlaubt) ausgelassen wurden,
    # wird das Serienende um genau diese Anzahl Wochen erweitert.
    if skipped_conflict_weeks > 0:
        compensated_recurrence_end = recurrence_end_local + timedelta(days=7 * skipped_conflict_weeks)
        for entry in created_bookings:
            entry.recurrence_end = compensated_recurrence_end

    db.flush()
    new_invite_events = [(booking, inv) for booking in created_bookings for inv in booking.invites]
    db.commit()
    for b in created_bookings:
        db.refresh(b)
    if overridden_entries_for_notification:
        queue_booking_cancellation_notification_emails(
            background_tasks,
            overridden_entries_for_notification,
            cancelled_by_name=display_name(user),
            actor_user_id=user.id,
        )
    if new_invite_events:
        queue_invite_notification_emails(background_tasks, new_invite_events, display_name(user))

    result = RecurringBookingResult(
        bookings=[booking_to_response(b, skipped_invites=skipped_invites) for b in created_bookings],
        failures=failures,
    )
    return BookingCreateResponse(recurring_result=result)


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
    policy = BookingPolicy(user)
    normalized_email_val = normalize_email(user.email)
    query = (
        db.query(RoomBooking)
        .join(Room)
        .options(joinedload(RoomBooking.room), selectinload(RoomBooking.invites), joinedload(RoomBooking.user))
    )

    if public_only:
        query = query.filter(RoomBooking.group_type == "public")
    elif not policy.can_view_all:
        query = query.filter(RoomBooking.user_id == user.id)

    if room_code:
        query = query.filter(Room.code == room_code)

    if status_filter:
        query = query.filter(RoomBooking.status == status_filter)

    booking_map: dict[UUID, RoomBookingOut] = {}
    for entry in query.order_by(RoomBooking.start_time.asc()).all():
        booking_map[entry.booking_id] = booking_to_response(entry)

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
            .filter(RoomBookingInvite.invitee_email == normalized_email_val)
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
            booking_map[booking.booking_id] = booking_to_response(booking, participant_status=participant_state)

    # Nur künftige öffentliche Lerngruppen, falls public_only aktiviert ist
    if public_only:
        now_local = datetime.now(tz=LOCAL_TZ)
        booking_map = {
            k: v
            for k, v in booking_map.items()
            if v.group_type == "public"
            and v.status not in CANCELLED_BOOKING_STATES
            and to_local_timezone(v.end_time) > now_local
        }
        # Teilnehmerstatus für den Aufrufer ergänzen (pending/accepted)
        if booking_map:
            invite_states = (
                db.query(RoomBookingInvite)
                .join(RoomBooking)
                .filter(RoomBookingInvite.invitee_email == normalized_email_val)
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


@router.get("/export")
def export_bookings(
    format: str = Query("csv", pattern="^(csv|excel)$"),
    session_info: Tuple[str, User] = Depends(require_session),
    db: Session = Depends(get_session),
):
    _, user = session_info
    require_roles(user, {"admin"}, "Nur Admins dürfen Buchungsdaten exportieren.")

    entries = (
        db.query(RoomBooking)
        .options(joinedload(RoomBooking.room), joinedload(RoomBooking.user), selectinload(RoomBooking.invites))
        .order_by(RoomBooking.start_time.asc())
        .all()
    )
    headers = [
        "Buchung-ID",
        "Raumcode",
        "Raumname",
        "Gebäude",
        "Etage",
        "Startzeit",
        "Endzeit",
        "Zweck",
        "Gruppentyp",
        "Status",
        "Organisator E-Mail",
        "Organisator Name",
        "Max. Teilnehmer",
        "Bestätigt",
        "Ausstehende Einladungen",
        "Serien-ID",
        "Serienende",
    ]
    rows = _booking_export_rows(entries)
    timestamp = datetime.now(tz=LOCAL_TZ).strftime("%Y%m%d_%H%M%S")

    if format == "excel":
        xml_content = _as_excel_xml(headers, rows)
        return Response(
            content=xml_content.encode("utf-8"),
            media_type="application/vnd.ms-excel; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="buchungsdaten_{timestamp}.xls"'},
        )

    stream = StringIO()
    writer = csv.writer(stream, delimiter=";")
    writer.writerow(headers)
    writer.writerows(rows)
    csv_content = "\ufeff" + stream.getvalue()
    return Response(
        content=csv_content.encode("utf-8"),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="buchungsdaten_{timestamp}.csv"'},
    )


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
        .filter(RoomBookingInvite.invitee_email == normalize_email(user.email))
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

    return BookingInviteListResponse(invites=[invite_to_summary(inv) for inv in grouped.values()])


@router.get("/invites/{invite_code}", response_model=BookingInviteDetailResponse)
# Liefert Metadaten zu einem Invite-Code (für öffentliche Links)
def get_invite(invite_code: UUID, db: Session = Depends(get_session)):
    invite = get_invite_by_code(db, invite_code)
    if not invite:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Einladung wurde nicht gefunden oder ist bereits storniert.")
    return BookingInviteDetailResponse(invite=invite_to_summary(invite))


@router.post("/invites/{invite_code}/accept", response_model=BookingInviteSummaryOut)
# Markiert eine Einladung als akzeptiert (nur invitee selbst)
def accept_invite(
    invite_code: UUID,
    session_info: Tuple[str, User] = Depends(require_session),
    db: Session = Depends(get_session),
):
    _, user = session_info
    invite = get_invite_by_code(db, invite_code)
    if not invite:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Einladung wurde nicht gefunden.")
    ensure_invite_access(invite, user)

    target_email = normalize_email(user.email)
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
        if to_local_timezone(booking.end_time) <= now_local:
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
    return invite_to_summary(invite)


@router.post("/invites/{invite_code}/decline", response_model=BookingInviteSummaryOut)
# Markiert eine Einladung als abgelehnt (nur invitee selbst)
def decline_invite(
    invite_code: UUID,
    session_info: Tuple[str, User] = Depends(require_session),
    db: Session = Depends(get_session),
):
    _, user = session_info
    invite = get_invite_by_code(db, invite_code)
    if not invite:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Einladung wurde nicht gefunden.")
    ensure_invite_access(invite, user)

    target_email = normalize_email(user.email)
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
    return invite_to_summary(invite)


@router.post("/{booking_id}/invites", response_model=AddInvitesResult)
def add_invites_to_booking(
    booking_id: UUID,
    payload: BookingInviteAddRequest,
    background_tasks: BackgroundTasks,
    session_info: Tuple[str, User] = Depends(require_session),
    db: Session = Depends(get_session),
):
    _, user = session_info
    policy = BookingPolicy(user)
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
        return AddInvitesResult(bookings=[booking_to_response(booking)], failures=[], skipped_invites=[])

    # valide und vorbereiten
    owner_email = normalize_email(user.email)
    normalized_invites, skipped_initial = process_invites(payload.invites, policy, db, owner_email)

    if skipped_initial:
        skipped_display = ", ".join(sorted(set(skipped_initial)))
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"Folgende Nutzer existieren nicht im System oder sind nicht einladbar: {skipped_display}",
        )

    if not normalized_invites:
        return AddInvitesResult(bookings=[booking_to_response(booking)], failures=[], skipped_invites=[])

    def _active_invite_count(b: RoomBooking) -> int:
        return len([inv for inv in b.invites if inv.status != BOOKING_INVITE_STATUSES["cancelled"]])

    def _pending_invite_count(b: RoomBooking) -> int:
        return len([inv for inv in b.invites if inv.status == BOOKING_INVITE_STATUSES["pending"]])

    def _add_invites_to_booking(target: RoomBooking):
        existing_emails = {inv.invitee_email.lower() for inv in target.invites if inv.status != BOOKING_INVITE_STATUSES["cancelled"]}
        new_invites = []
        already_invited: list[str] = []
        for inv in normalized_invites:
            email = normalize_email(inv.invitee_email)
            if email in existing_emails:
                already_invited.append(email)
                continue
        if already_invited:
            duplicates = ", ".join(sorted(set(already_invited)))
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                f"Folgende Nutzer sind bereits eingeladen: {duplicates}",
            )
        for inv in normalized_invites:
            email = normalize_email(inv.invitee_email)
            new_invites.append(
                RoomBookingInvite(invitee_email=email, invitee_name=inv.invitee_name)
            )
            existing_emails.add(email)
        if not new_invites:
            return False, []
        # Vorab-Hard-Limits prüfen
        invite_limit = _capacity_limit_for_policy(policy, target.room.capacity)
        if _active_invite_count(target) + len(new_invites) > invite_limit:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                "Zu viele Einladungen für diesen Raum.",
            )
        # confirmed_participants enthält Organisator + akzeptierte Einladungen.
        # Für die Kapazitätsprüfung dürfen daher nur ausstehende Einladungen addiert werden.
        if target.confirmed_participants + _pending_invite_count(target) + len(new_invites) > target.max_participants:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                "Teilnehmerzahl überschreitet die Raumkapazität.",
            )
        target.invites.extend(new_invites)
        target.updated_at = datetime.now(tz=LOCAL_TZ)
        return True, new_invites

    # Serien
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
            raise
        if not ok:
            return AddInvitesResult(bookings=[booking_to_response(booking, skipped_invites=skipped_initial)], failures=[], skipped_invites=skipped_initial)
        updated_bookings.append(booking)
        new_invite_events.extend((booking, invite) for invite in added_invites)

    if not updated_bookings:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Keine künftigen Termine zum Einladen gefunden.")

    db.commit()
    for b in updated_bookings:
        db.refresh(b)
    if new_invite_events:
        queue_invite_notification_emails(background_tasks, new_invite_events, display_name(user))

    skipped = list({*skipped_initial})
    responses = [booking_to_response(b, skipped_invites=skipped) for b in updated_bookings]
    return AddInvitesResult(bookings=responses, failures=failures, skipped_invites=skipped)


@router.get("/{booking_id}", response_model=RoomBookingOut)
def get_booking_detail(
    booking_id: UUID,
    session_info: Tuple[str, User] = Depends(require_session),
    db: Session = Depends(get_session),
):
    _, user = session_info
    policy = BookingPolicy(user)
    booking = (
        db.query(RoomBooking)
        .options(joinedload(RoomBooking.room), selectinload(RoomBooking.invites), joinedload(RoomBooking.user))
        .filter(RoomBooking.booking_id == booking_id)
        .first()
    )
    if not booking:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Buchung wurde nicht gefunden.")
    
    # Access Check: Owner OR Invited OR Privileged View
    is_owner = booking.user_id == user.id
    is_invited = any(inv.invitee_email == normalize_email(user.email) for inv in booking.invites)
    if not (is_owner or is_invited or policy.can_view_all):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Du hast keinen Zugriff auf diese Buchung.")

    participant_status = participant_status_for_user(booking, user)
    return booking_to_response(booking, participant_status=participant_status)


@router.patch("/{booking_id}", response_model=RoomBookingOut)
def update_booking(
    booking_id: UUID,
    payload: RoomBookingUpdate,
    background_tasks: BackgroundTasks,
    session_info: Tuple[str, User] = Depends(require_session),
    db: Session = Depends(get_session),
):
    _, user = session_info
    policy = BookingPolicy(user)
    booking = (
        db.query(RoomBooking)
        .options(joinedload(RoomBooking.room), joinedload(RoomBooking.user), selectinload(RoomBooking.invites))
        .filter(RoomBooking.booking_id == booking_id)
        .first()
    )
    if not booking:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Buchung wurde nicht gefunden.")
    
    if not policy.can_edit_booking(booking.user_id, booking.user):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Keine Berechtigung zum Bearbeiten.")

    if booking.status in CANCELLED_BOOKING_STATES and not payload.cancel:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Diese Buchung ist bereits beendet.")

    has_changes = False
    room = booking.room
    now_local = datetime.now(tz=LOCAL_TZ)
    booking_end_local = to_local_timezone(booking.end_time)
    cancelled_entries_for_notification: list[RoomBooking] = []

    if payload.cancel:
        if booking_end_local < now_local and not payload.cancel_series:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Vergangene Buchungen können nicht mehr storniert werden.")
        if payload.cancel_series and booking.recurrence_id:
            series = (
                db.query(RoomBooking)
                .options(joinedload(RoomBooking.room), joinedload(RoomBooking.user), selectinload(RoomBooking.invites))
                .filter(RoomBooking.recurrence_id == booking.recurrence_id)
                .filter(~RoomBooking.status.in_(CANCELLED_BOOKING_STATES))
                .all()
            )
            for entry in series:
                if to_local_timezone(entry.end_time) < now_local:
                    continue
                if entry.user_id != user.id:
                    cancelled_entries_for_notification.append(entry)
                cancel_booking(entry)
            has_changes = True
        else:
            if booking.user_id != user.id:
                cancelled_entries_for_notification.append(booking)
            cancel_booking(booking)
            has_changes = True
    else:
        if booking_end_local < now_local:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Vergangene Buchungen können nicht mehr bearbeitet werden.")

        if payload.apply_to_series and booking.recurrence_id:
            base_start = to_local_timezone(booking.start_time)
            base_end = to_local_timezone(booking.end_time)
            new_start = to_local_timezone(payload.start_time) if payload.start_time else base_start
            new_end = to_local_timezone(payload.end_time) if payload.end_time else base_end

            if new_end <= new_start:
                raise HTTPException(status.HTTP_400_BAD_REQUEST, "Endzeit muss nach der Startzeit liegen.")

            series_start_raw, _ = get_series_window(db, booking.recurrence_id)
            series_start_local = to_local_timezone(series_start_raw) if series_start_raw else base_start
            series_end_local = to_local_timezone(booking.recurrence_end) if booking.recurrence_end else None
            if not series_end_local:
                raise HTTPException(status.HTTP_400_BAD_REQUEST, "recurrence_end ist erforderlich für Wiederholungen.")

            start_offset = new_start - base_start if payload.start_time else timedelta(0)
            duration = new_end - new_start

            series_entries = (
                db.query(RoomBooking)
                .options(joinedload(RoomBooking.room), selectinload(RoomBooking.invites))
                .filter(RoomBooking.recurrence_id == booking.recurrence_id)
                .all()
            )
            active_series_entries = [entry for entry in series_entries if entry.status not in CANCELLED_BOOKING_STATES]
            planned_series_slots = int(((series_end_local.date() - series_start_local.date()).days // 7) + 1)
            remaining_extra_slots = max(0, planned_series_slots - len(active_series_entries))

            updated_entries: list[RoomBooking] = []
            for entry in series_entries:
                entry_end_local = to_local_timezone(entry.end_time)
                if entry_end_local < now_local or entry.status in CANCELLED_BOOKING_STATES:
                    continue

                entry_start_local = to_local_timezone(entry.start_time)
                target_start = entry_start_local + start_offset if payload.start_time else entry_start_local
                target_end = target_start + duration if (payload.start_time or payload.end_time) else entry_end_local

                if payload.start_time or payload.end_time:
                    if target_end <= target_start:
                        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Endzeit muss nach der Startzeit liegen.")
                    if target_start < now_local:
                        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Vergangene Zeiträume können nicht gebucht werden.")
                    if target_start > series_end_local:
                        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Termin liegt nach dem Serienende.")
                    
                    ensure_within_hours(db, entry.room, target_start, target_end)
                    policy.validate_request(target_start, target_end)

                    conflicts = ensure_no_overlap(db, entry.room, target_start, target_end, ignore_booking_id=entry.booking_id)
                    for conflict in conflicts:
                        if not policy.can_override(conflict.user):
                             raise HTTPException(status.HTTP_409_CONFLICT, "Der Raum ist in diesem Zeitraum bereits belegt.")
                        if conflict.user_id != user.id:
                            cancelled_entries_for_notification.append(conflict)
                        cancel_booking(conflict)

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
                            "Die neue Teilnehmerzahl liegt unter der bereits bestätigten Teilnahme.",
                        )
                    allowed_capacity = _capacity_limit_for_policy(policy, entry.room.capacity)
                    if new_capacity > allowed_capacity:
                         raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Kapazität überschreitet das Limit ({allowed_capacity}).")
                    
                    entry.max_participants = new_capacity
                    has_changes = True

                entry.updated_at = datetime.now(tz=LOCAL_TZ)
                updated_entries.append(entry)

            if payload.add_date:
                if remaining_extra_slots <= 0:
                    raise HTTPException(
                        status.HTTP_400_BAD_REQUEST,
                        "Es sind keine zusätzlichen Serientermine mehr verfügbar.",
                    )
                target_date_local = to_local_timezone(payload.add_date)
                target_start = base_start.replace(
                    year=target_date_local.year,
                    month=target_date_local.month,
                    day=target_date_local.day,
                )
                target_end = target_start + duration
                if target_start < now_local:
                    raise HTTPException(status.HTTP_400_BAD_REQUEST, "Vergangene Zeiträume können nicht gebucht werden.")
                earliest_allowed_start = series_start_local - timedelta(days=7 * remaining_extra_slots)
                if target_start < earliest_allowed_start:
                    raise HTTPException(
                        status.HTTP_400_BAD_REQUEST,
                        "Der gewählte Termin liegt zu weit vor dem Serienstart.",
                    )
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

                ensure_within_hours(db, room, target_start, target_end)
                policy.validate_request(target_start, target_end)

                conflicts = ensure_no_overlap(db, room, target_start, target_end)
                for conflict in conflicts:
                    if not policy.can_override(conflict.user):
                            raise HTTPException(status.HTTP_409_CONFLICT, "Der Raum ist bereits belegt.")
                    if conflict.user_id != user.id:
                        cancelled_entries_for_notification.append(conflict)
                    cancel_booking(conflict)

                # Validation logic that was in _ensure_no_overlap_for_user_student & _ensure_student_active_booking_limit
                if policy.priority < 20: 
                    parallel_booking = db.query(RoomBooking).filter(RoomBooking.user_id == user.id, ~RoomBooking.status.in_(CANCELLED_BOOKING_STATES), RoomBooking.start_time < target_end, RoomBooking.end_time > target_start).first()
                    if parallel_booking:
                        raise HTTPException(status.HTTP_409_CONFLICT, "Du hast in diesem Zeitraum bereits eine andere Buchung.")
                
                # Keine neue Buchungseinheit: Termin wird in bestehende Serie eingefügt (Serie zählt als 1)

                allowed_capacity = _capacity_limit_for_policy(policy, room.capacity)
                if booking.max_participants > allowed_capacity:
                     raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Kapazität überschreitet das Limit ({allowed_capacity}).")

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
                        "Teilnehmerzahl überschreitet die Raumkapazität.",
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
                raise HTTPException(status.HTTP_400_BAD_REQUEST, "Keine künftigen Termine zum Bearbeiten gefunden.")
        else:
            if booking.recurrence_id and (payload.start_time or payload.end_time or payload.add_date):
                raise HTTPException(
                    status.HTTP_400_BAD_REQUEST,
                    "Zeitänderungen für Serien sind nur für die gesamte Serie möglich.",
                )
            new_start = booking.start_time
            new_end = booking.end_time
            if payload.start_time:
                new_start = to_local_timezone(payload.start_time)
            if payload.end_time:
                new_end = to_local_timezone(payload.end_time)
            if payload.start_time or payload.end_time:
                if new_end <= new_start:
                    raise HTTPException(status.HTTP_400_BAD_REQUEST, "Endzeit muss nach der Startzeit liegen.")
                now_local = datetime.now(LOCAL_TZ)
                if new_start < now_local:
                    raise HTTPException(status.HTTP_400_BAD_REQUEST, "Vergangene Zeiträume können nicht gebucht werden.")
                
                ensure_within_hours(db, room, new_start, new_end)
                policy.validate_request(new_start, new_end)

                conflicts = ensure_no_overlap(db, room, new_start, new_end, ignore_booking_id=booking.booking_id)
                for conflict in conflicts:
                    if not policy.can_override(conflict.user):
                        raise HTTPException(status.HTTP_409_CONFLICT, "Der Raum ist in diesem Zeitraum bereits belegt.")
                    if conflict.user_id != user.id:
                        cancelled_entries_for_notification.append(conflict)
                    cancel_booking(conflict)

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
                policy.validate_request(booking.start_time, booking.end_time, group_type=payload.group_type)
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
                allowed_capacity = _capacity_limit_for_policy(policy, booking.room.capacity)
                if new_capacity > allowed_capacity:
                    raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Kapazität überschreitet das Limit ({allowed_capacity}).")
                
                booking.max_participants = new_capacity
                has_changes = True

    if not has_changes:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Keine Änderungen übermittelt.")

    booking.updated_at = datetime.now(tz=LOCAL_TZ)
    db.commit()
    if cancelled_entries_for_notification:
        queue_booking_cancellation_notification_emails(
            background_tasks,
            cancelled_entries_for_notification,
            cancelled_by_name=display_name(user),
            actor_user_id=user.id,
        )
    db.refresh(booking)
    participant_status = participant_status_for_user(booking, user)
    return booking_to_response(booking, participant_status=participant_status)


@router.post("/{booking_id}/leave")
def leave_booking(
    booking_id: UUID,
    session_info: Tuple[str, User] = Depends(require_session),
    db: Session = Depends(get_session),
):
    _, user = session_info
    normalized_email_val = normalize_email(user.email)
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
            if entry.invitee_email == normalized_email_val and entry.status != BOOKING_INVITE_STATUSES["cancelled"]
        ),
        None,
    )
    if not invite:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Einladung wurde nicht gefunden.")

    # Keine Stornierung von Einladungen in der Vergangenheit zulassen
    now_local = datetime.now(tz=LOCAL_TZ)
    if to_local_timezone(booking.end_time) < now_local:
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
    normalized_email_val = normalize_email(user.email)
    booking = (
        db.query(RoomBooking)
        .options(selectinload(RoomBooking.invites), joinedload(RoomBooking.room), joinedload(RoomBooking.user))
        .filter(RoomBooking.booking_id == booking_id)
        .first()
    )
    if not booking:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Buchung wurde nicht gefunden.")
    ensure_room_bookable(booking.room, policy)
    if booking.group_type != "public":
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Beitritt ist nur für Lerngruppen möglich.")
    if booking.user_id == user.id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Du bist Organisator dieser Lerngruppe.")
    if booking.status in CANCELLED_BOOKING_STATES:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Diese Lerngruppe ist nicht mehr aktiv.")

    now_local = datetime.now(tz=LOCAL_TZ)

    # Bereits beigetreten? Dann klarer Fehler
    accepted_filter = (
        db.query(RoomBookingInvite)
        .join(RoomBooking)
        .filter(RoomBookingInvite.invitee_email == normalized_email_val)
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
        if to_local_timezone(entry.end_time) < now_local:
            continue
        
        # Prüfen, ob bereits eingeladen/teilnehmend (egal welcher Status)
        existing_invite = next((inv for inv in entry.invites if inv.invitee_email == normalized_email_val), None)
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
            invitee_email=normalized_email_val,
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

    responses = [booking_to_response(b, participant_status="accepted") for b in updated]
    return JoinBookingsResponse(bookings=responses)
