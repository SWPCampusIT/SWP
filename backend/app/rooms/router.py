from datetime import datetime, time, timedelta, date

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from backend.db.session import get_session
from backend.db.models import Room, BuildingHours, RoomBooking, User
from backend.app.models import (
    BuildingCreateRequest,
    BuildingDeleteResponse,
    BuildingListResponse,
    BuildingOut,
    BuildingUpdateRequest,
    RoomOut,
    RoomListResponse,
    RoomDetailResponse,
    RoomAvailabilitySearchResponse,
    BuildingHoursOut,
    RoomCreateIn,
    RoomUpdateIn,
)
from backend.app.constants import CANCELLED_BOOKING_STATES, LOCAL_TZ, UNBOOKABLE_ROOM_STATES
from backend.app.auth.router import optional_session, require_session
from backend.app.bookings.policy import BookingPolicy

router = APIRouter()

def _ensure_admin(user_obj: User) -> None:
    policy = BookingPolicy(user_obj)
    policy.check_manage_rooms_permission()


def _normalize_building_code(value: str) -> str:
    return (value or "").strip().upper()


def _can_book_reserved_room(user_obj: User | None) -> bool:
    if not user_obj:
        return False
    policy = BookingPolicy(user_obj)
    return policy.priority >= 40


def _parse_hour_rows(payload_hours):
    seen_weekdays: set[int] = set()
    parsed: list[tuple[int, time, time]] = []
    for entry in payload_hours:
        if entry.weekday in seen_weekdays:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Jeder Wochentag darf nur einmal vorkommen.")
        seen_weekdays.add(entry.weekday)
        try:
            open_time_value = datetime.strptime(entry.open_time, "%H:%M").time()
            close_time_value = datetime.strptime(entry.close_time, "%H:%M").time()
        except ValueError:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Uhrzeiten müssen im Format HH:MM angegeben werden.")
        if open_time_value >= close_time_value:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Öffnungszeit muss vor Schließzeit liegen.")
        parsed.append((entry.weekday, open_time_value, close_time_value))
    return parsed


def _serialize_building(db: Session, building_code: str) -> BuildingOut:
    code = _normalize_building_code(building_code)
    room_count = db.query(func.count(Room.room_id)).filter(Room.building_code == code).scalar() or 0
    hours = (
        db.query(BuildingHours)
        .filter(BuildingHours.building_code == code)
        .order_by(BuildingHours.weekday.asc())
        .all()
    )
    return BuildingOut(
        building_code=code,
        room_count=room_count,
        hours=[
            BuildingHoursOut(
                weekday=entry.weekday,
                open_time=entry.open_time.strftime("%H:%M"),
                close_time=entry.close_time.strftime("%H:%M"),
            )
            for entry in hours
        ],
    )


def _next_building_hours_id(db: Session) -> int:
    current_max = db.query(func.max(BuildingHours.id)).scalar()
    return int(current_max or 0) + 1


@router.get("/", response_model=RoomListResponse)
def list_rooms( #Filter der Räume - Übergabe
    building: str | None = Query(default=None, description="Filter nach Gebäude, z.B. 'A'"),
    floor: int | None = Query(default=None, description="Filter nach Etage"),
    has_beamer: bool | None = Query(default=None),
    has_hybrid: bool | None = Query(default=None),
    status_filter: str | None = Query(
        default=None,
        description="Filter nach Status (buchbar, reserviert, gesperrt, wartung)",
    ),
    db: Session = Depends(get_session),
):
    query = db.query(Room)

    #Filter für die Abfrage werden "addiert" ergänzt
    if building:
        query = query.filter(Room.building_code == building.upper())
    if floor is not None:
        query = query.filter(Room.floor == floor)
    if has_beamer is not None:
        query = query.filter(Room.has_beamer == has_beamer)
    if has_hybrid is not None:
        query = query.filter(Room.has_hybrid == has_hybrid)
    if status_filter:
        query = query.filter(Room.status == status_filter)

    #Abfrage mit übergebenen Filtern wird in der DB ausgeführt und als RoomList zurückgegeben
    rooms = query.order_by(Room.building_code, Room.floor, Room.room_number).all()
    return RoomListResponse(rooms=[RoomOut.model_validate(room, from_attributes=True) for room in rooms])


@router.post("/", response_model=RoomOut, status_code=status.HTTP_201_CREATED)
def create_room(
    payload: RoomCreateIn,
    session_info: tuple[str, User] = Depends(require_session),
    db: Session = Depends(get_session),
):
    _, user = session_info
    _ensure_admin(user)

    existing = db.query(Room).filter(Room.code == payload.code).first()
    if existing:
        raise HTTPException(status.HTTP_409_CONFLICT, "Ein Raum mit diesem Code existiert bereits.")

    building_code = _normalize_building_code(payload.building_code)
    has_building_hours = (
        db.query(BuildingHours.id)
        .filter(BuildingHours.building_code == building_code)
        .first()
        is not None
    )
    if not has_building_hours:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Gebäude existiert nicht in den Gebäudezeiten. Bitte zuerst Gebäudezeiten anlegen.",
        )

    room = Room(
        code=payload.code,
        building_code=building_code,
        floor=payload.floor,
        room_number=payload.room_number,
        capacity=payload.capacity,
        status=payload.status,
        has_beamer=payload.has_beamer,
        has_hdmi=payload.has_hdmi,
        has_hybrid=payload.has_hybrid,
        name=payload.name,
        description=payload.description,
    )
    db.add(room)
    db.commit()
    db.refresh(room)
    return RoomOut.model_validate(room, from_attributes=True)


@router.get("/buildings", response_model=BuildingListResponse)
def list_buildings(
    db: Session = Depends(get_session),
):
    hour_codes = {code for (code,) in db.query(BuildingHours.building_code).distinct().all() if code}
    codes = sorted({_normalize_building_code(code) for code in hour_codes})
    return BuildingListResponse(buildings=[_serialize_building(db, code) for code in codes])


@router.get("/availability", response_model=RoomAvailabilitySearchResponse)
def search_room_availability(
    start_time: str = Query(..., description="Startzeit im Format HH:MM"),
    end_time: str = Query(..., description="Endzeit im Format HH:MM"),
    date_value: str | None = Query(default=None, alias="date", description="Optionales Datum YYYY-MM-DD"),
    db: Session = Depends(get_session),
):
    try:
        start_time_value = datetime.strptime(start_time, "%H:%M").time()
        end_time_value = datetime.strptime(end_time, "%H:%M").time()
    except ValueError:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Uhrzeiten müssen im Format HH:MM angegeben werden.")
    if end_time_value <= start_time_value:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Endzeit muss nach Startzeit liegen.")

    if date_value:
        try:
            target_date = datetime.strptime(date_value, "%Y-%m-%d").date()
        except ValueError:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Ungültiges Datum. Erwartet: YYYY-MM-DD.")
    else:
        target_date = datetime.now(LOCAL_TZ).date()

    weekday = target_date.isoweekday()
    request_start = _combine_with_date(target_date, start_time_value)
    request_end = _combine_with_date(target_date, end_time_value)

    candidate_rooms = db.query(Room).filter(Room.status.notin_(UNBOOKABLE_ROOM_STATES)).all()
    if not candidate_rooms:
        return RoomAvailabilitySearchResponse(
            date=target_date.isoformat(),
            start_time=start_time,
            end_time=end_time,
            room_codes=[],
        )

    building_codes = {_normalize_building_code(room.building_code) for room in candidate_rooms if room.building_code}
    building_hours_rows = (
        db.query(BuildingHours)
        .filter(BuildingHours.weekday == weekday)
        .filter(func.upper(func.trim(BuildingHours.building_code)).in_(building_codes))
        .all()
    )
    hours_map: dict[str, BuildingHours] = {
        _normalize_building_code(entry.building_code): entry for entry in building_hours_rows
    }

    within_hours_room_ids: list = []
    for room in candidate_rooms:
        normalized_code = _normalize_building_code(room.building_code)
        day_hours = hours_map.get(normalized_code)
        if day_hours:
            open_dt = _combine_with_date(target_date, day_hours.open_time)
            close_dt = _combine_with_date(target_date, day_hours.close_time)
        else:
            fallback = _default_hours_for_weekday(weekday)
            if not fallback:
                continue
            open_dt = _combine_with_date(target_date, fallback[0])
            close_dt = _combine_with_date(target_date, fallback[1])
        if request_start < open_dt or request_end > close_dt:
            continue
        within_hours_room_ids.append(room.room_id)

    if not within_hours_room_ids:
        return RoomAvailabilitySearchResponse(
            date=target_date.isoformat(),
            start_time=start_time,
            end_time=end_time,
            room_codes=[],
        )

    occupied_room_ids = {
        room_id
        for (room_id,) in (
            db.query(RoomBooking.room_id)
            .filter(RoomBooking.room_id.in_(within_hours_room_ids))
            .filter(~RoomBooking.status.in_(CANCELLED_BOOKING_STATES))
            .filter(RoomBooking.start_time < request_end)
            .filter(RoomBooking.end_time > request_start)
            .distinct()
            .all()
        )
    }

    available_room_codes = sorted(
        {
            room.code
            for room in candidate_rooms
            if room.room_id in within_hours_room_ids and room.room_id not in occupied_room_ids
        }
    )
    return RoomAvailabilitySearchResponse(
        date=target_date.isoformat(),
        start_time=start_time,
        end_time=end_time,
        room_codes=available_room_codes,
    )


@router.post("/buildings", response_model=BuildingOut, status_code=status.HTTP_201_CREATED)
def create_building(
    payload: BuildingCreateRequest,
    session_info: tuple[str, User] = Depends(require_session),
    db: Session = Depends(get_session),
):
    _, user = session_info
    _ensure_admin(user)
    building_code = _normalize_building_code(payload.building_code)

    exists = (
        db.query(Room.room_id).filter(Room.building_code == building_code).first() is not None
        or db.query(BuildingHours.id).filter(BuildingHours.building_code == building_code).first() is not None
    )
    if exists:
        raise HTTPException(status.HTTP_409_CONFLICT, "Gebäude existiert bereits.")

    parsed_hours = _parse_hour_rows(payload.hours)
    next_id = _next_building_hours_id(db)
    for weekday, open_time_value, close_time_value in parsed_hours:
        db.add(
            BuildingHours(
                id=next_id,
                building_code=building_code,
                weekday=weekday,
                open_time=open_time_value,
                close_time=close_time_value,
            )
        )
        next_id += 1
    db.commit()
    return _serialize_building(db, building_code)


@router.patch("/buildings/{building_code}", response_model=BuildingOut)
def update_building(
    building_code: str,
    payload: BuildingUpdateRequest,
    session_info: tuple[str, User] = Depends(require_session),
    db: Session = Depends(get_session),
):
    _, user = session_info
    _ensure_admin(user)
    normalized_code = _normalize_building_code(building_code)

    exists = (
        db.query(Room.room_id).filter(Room.building_code == normalized_code).first() is not None
        or db.query(BuildingHours.id).filter(BuildingHours.building_code == normalized_code).first() is not None
    )
    if not exists:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Gebäude wurde nicht gefunden.")

    parsed_hours = _parse_hour_rows(payload.hours)
    db.query(BuildingHours).filter(BuildingHours.building_code == normalized_code).delete(synchronize_session=False)
    next_id = _next_building_hours_id(db)
    for weekday, open_time_value, close_time_value in parsed_hours:
        db.add(
            BuildingHours(
                id=next_id,
                building_code=normalized_code,
                weekday=weekday,
                open_time=open_time_value,
                close_time=close_time_value,
            )
        )
        next_id += 1
    db.commit()
    return _serialize_building(db, normalized_code)


@router.delete("/buildings/{building_code}", response_model=BuildingDeleteResponse)
def delete_building(
    building_code: str,
    force: bool = Query(default=False, description="Wenn true, löscht Räume und Buchungen dieses Gebäudes mit."),
    session_info: tuple[str, User] = Depends(require_session),
    db: Session = Depends(get_session),
):
    _, user = session_info
    _ensure_admin(user)
    normalized_code = _normalize_building_code(building_code)

    rooms = db.query(Room).filter(Room.building_code == normalized_code).all()
    room_ids = [room.room_id for room in rooms]
    deleted_rooms = len(rooms)
    deleted_bookings = 0
    if room_ids:
        deleted_bookings = (
            db.query(func.count(RoomBooking.booking_id))
            .filter(RoomBooking.room_id.in_(room_ids))
            .scalar()
            or 0
        )

    has_hours = db.query(BuildingHours.id).filter(BuildingHours.building_code == normalized_code).first() is not None
    if not rooms and not has_hours:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Gebäude wurde nicht gefunden.")

    if deleted_rooms > 0 and not force:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            {
                "detail": "Gebäude hat noch Räume. Für Löschung bestätige mit force=true.",
                "deleted_rooms": deleted_rooms,
                "deleted_bookings": deleted_bookings,
            },
        )

    db.query(BuildingHours).filter(BuildingHours.building_code == normalized_code).delete(synchronize_session=False)
    for room in rooms:
        db.delete(room)
    db.commit()

    return BuildingDeleteResponse(
        building_code=normalized_code,
        deleted_rooms=deleted_rooms,
        deleted_bookings=deleted_bookings,
    )

#Beim Klick auf Details wird der URL den Raum-Code übergeben, die API-Route übergibt dann den Code und hier wird dann die jeweilige Abfrage ausgeführt
@router.get("/{code}", response_model=RoomDetailResponse)
def get_room(
    code: str,
    start_date: str | None = Query(
        default=None,
        description="Optionaler Wochenstart (YYYY-MM-DD). Standard: aktueller Wochen-Montag.",
    ),
    session_info: tuple[str, User] | None = Depends(optional_session),
    db: Session = Depends(get_session),
):
    current_user = session_info[1] if session_info else None
    room = db.query(Room).filter(Room.code == code).first()
    if not room:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Raum wurde nicht gefunden.")
    hours = (
        db.query(BuildingHours)
        .filter(BuildingHours.building_code == room.building_code)
        .order_by(BuildingHours.weekday.asc())
        .all()
    )
    availability = _build_today_availability(db, room)
    upcoming_bookings = (
        _build_week_bookings(db, room, start_date, current_user=current_user) if current_user else []
    )
    is_bookable = room.status not in UNBOOKABLE_ROOM_STATES
    if room.status == "reserviert" and _can_book_reserved_room(current_user):
        is_bookable = True
    bookable_reason = None
    if not is_bookable:
        bookable_reason = f"Dieser Raum ist aktuell nicht buchbar (Status: {room.status})."

    return RoomDetailResponse(
        room=RoomOut.model_validate(room, from_attributes=True),
        building_hours=_build_weekly_hours_response(hours),
        availability_date=availability["date"].isoformat(),
        availability_today=availability["slots"],
        availability_note=availability["note"],
        is_bookable=is_bookable,
        bookable_reason=bookable_reason,
        upcoming_bookings=upcoming_bookings,
    )


@router.patch("/{code}", response_model=RoomOut)
def update_room(
    code: str,
    payload: RoomUpdateIn,
    session_info: tuple[str, User] = Depends(require_session),
    db: Session = Depends(get_session),
):
    _, user = session_info
    _ensure_admin(user)

    room = db.query(Room).filter(Room.code == code).first()
    if not room:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Raum wurde nicht gefunden.")

    target_code = (payload.code or room.code).strip().upper()
    target_building = _normalize_building_code(payload.building_code or room.building_code)

    if payload.building_code is not None:
        has_building_hours = (
            db.query(BuildingHours.id)
            .filter(BuildingHours.building_code == target_building)
            .first()
            is not None
        )
        if not has_building_hours:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                "Gebäude existiert nicht in den Gebäudezeiten. Bitte zuerst Gebäudezeiten anlegen.",
            )

    if not target_code.startswith(target_building):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"Raumcode muss mit dem Gebäudecode beginnen (z. B. {target_building}...).",
        )

    if target_code != room.code:
        exists = db.query(Room.room_id).filter(Room.code == target_code).first() is not None
        if exists:
            raise HTTPException(status.HTTP_409_CONFLICT, "Ein Raum mit diesem Code existiert bereits.")
        room.code = target_code

    room.building_code = target_building

    if payload.floor is not None:
        room.floor = payload.floor
    if payload.room_number is not None:
        room.room_number = payload.room_number
    if payload.capacity is not None:
        room.capacity = payload.capacity
    if payload.status is not None:
        room.status = payload.status
    if payload.has_beamer is not None:
        room.has_beamer = payload.has_beamer
    if payload.has_hdmi is not None:
        room.has_hdmi = payload.has_hdmi
    if payload.has_hybrid is not None:
        room.has_hybrid = payload.has_hybrid
    if payload.name is not None:
        room.name = payload.name
    if payload.description is not None:
        room.description = payload.description

    db.commit()
    db.refresh(room)
    return RoomOut.model_validate(room, from_attributes=True)


@router.delete("/{code}", status_code=status.HTTP_204_NO_CONTENT)
def delete_room(
    code: str,
    session_info: tuple[str, User] = Depends(require_session),
    db: Session = Depends(get_session),
):
    _, user = session_info
    _ensure_admin(user)

    room = db.query(Room).filter(Room.code == code).first()
    if not room:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Raum wurde nicht gefunden.")

    has_bookings = (
        db.query(RoomBooking.booking_id)
        .filter(RoomBooking.room_id == room.room_id)
        .first()
        is not None
    )
    if has_bookings:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Raum kann nicht gelöscht werden, da bereits Buchungen existieren.",
        )

    db.delete(room)
    db.commit()


def _default_hours_for_weekday(weekday: int) -> tuple[time, time] | None:
    if weekday == 7:
        return None
    return time(hour=6, minute=0), time(hour=18, minute=0)


def _combine_with_date(base_date, time_value: time) -> datetime:
    combined = datetime.combine(base_date, time_value)
    return combined.replace(tzinfo=LOCAL_TZ)


def _convert_to_local(moment: datetime) -> datetime:
    if moment.tzinfo is None:
        return moment.replace(tzinfo=LOCAL_TZ)
    return moment.astimezone(LOCAL_TZ)


def _format_slot(start: datetime, end: datetime, status_label: str) -> dict:
    return {
        "start_time": start.strftime("%H:%M"),
        "end_time": end.strftime("%H:%M"),
        "status": status_label,
    }


def _build_weekly_hours_response(entries: list[BuildingHours]) -> list[BuildingHoursOut]:
    hours_map = {entry.weekday: entry for entry in entries}
    result: list[BuildingHoursOut] = []
    for weekday in range(1, 8):
        base = hours_map.get(weekday)
        if base:
            open_time_value = base.open_time
            close_time_value = base.close_time
        else:
            default = _default_hours_for_weekday(weekday)
            if not default:
                continue
            open_time_value, close_time_value = default
        result.append(
            BuildingHoursOut(
                weekday=weekday,
                open_time=open_time_value.strftime("%H:%M"),
                close_time=close_time_value.strftime("%H:%M"),
            )
        )
    return result


def _build_today_availability(db: Session, room: Room) -> dict:
    today_local = datetime.now(LOCAL_TZ)
    weekday = today_local.isoweekday()
    hours = (
        db.query(BuildingHours)
        .filter(BuildingHours.building_code == room.building_code, BuildingHours.weekday == weekday)
        .first()
    )
    if hours:
        open_time_value, close_time_value = hours.open_time, hours.close_time
    else:
        fallback = _default_hours_for_weekday(weekday)
        if not fallback:
            return {
                "date": today_local.date(),
                "slots": [],
                "note": "Gebäude heute geschlossen.",
            }
        open_time_value, close_time_value = fallback

    open_dt = _combine_with_date(today_local.date(), open_time_value)
    close_dt = _combine_with_date(today_local.date(), close_time_value)
    if close_dt <= open_dt:
        return {
            "date": today_local.date(),
            "slots": [],
            "note": "Keine gültigen Öffnungszeiten für heute.",
        }

    bookings = (
        db.query(RoomBooking)
        .filter(RoomBooking.room_id == room.room_id)
        .filter(~RoomBooking.status.in_(CANCELLED_BOOKING_STATES))
        .filter(RoomBooking.start_time < close_dt)
        .filter(RoomBooking.end_time > open_dt)
        .order_by(RoomBooking.start_time.asc())
        .all()
    )

    occupied_slots = []
    for booking in bookings:
        start = _convert_to_local(booking.start_time)
        end = _convert_to_local(booking.end_time)
        if end <= open_dt or start >= close_dt:
            continue
        booking_start = max(start, open_dt)
        booking_end = min(end, close_dt)
        if booking_start < booking_end:
            occupied_slots.append((booking_start, booking_end))

    occupied_slots.sort(key=lambda entry: entry[0], reverse=True)
    slots = [_format_slot(start, end, "belegt") for start, end in occupied_slots]
    note = None
    if not slots:
        note = "Heute liegen keine Buchungen vor."

    return {
        "date": today_local.date(),
        "slots": slots,
        "note": note,
    }


def _build_week_bookings(
    db: Session,
    room: Room,
    start_date_str: str | None,
    current_user: User | None = None,
) -> list[dict]:
    if start_date_str:
        try:
            parsed_date = datetime.strptime(start_date_str, "%Y-%m-%d").date()
        except ValueError:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Ungültiges Datum für start_date. Erwartet: YYYY-MM-DD.")
    else:
        today_local = datetime.now(LOCAL_TZ).date()
        parsed_date = today_local

    weekday_idx = parsed_date.isoweekday()
    week_monday = parsed_date - timedelta(days=weekday_idx - 1)

    week_start = datetime.combine(week_monday, time.min, tzinfo=LOCAL_TZ)
    week_end = week_start + timedelta(days=7)

    entries = (
        db.query(RoomBooking)
        .filter(RoomBooking.room_id == room.room_id)
        .filter(~RoomBooking.status.in_(CANCELLED_BOOKING_STATES))
        .filter(RoomBooking.start_time >= week_start)
        .filter(RoomBooking.start_time < week_end)
        .order_by(RoomBooking.start_time.asc())
        .all()
    )

    policy = BookingPolicy(current_user)
    viewer_is_privileged = policy.can_view_all
    upcoming = []
    for booking in entries:
        start = _convert_to_local(booking.start_time)
        end = _convert_to_local(booking.end_time)
        status_value = booking.status.value if hasattr(booking.status, "value") else str(booking.status)
        is_owner = bool(current_user and booking.user_id == current_user.id)
        is_private = booking.group_type == "private"
        can_view_private = is_owner or viewer_is_privileged
        purpose_value = booking.purpose
        if is_private and not can_view_private:
            purpose_value = "Private Gruppe"
        upcoming.append(
            {
                "start_time": start.isoformat(),
                "end_time": end.isoformat(),
                "status": status_value,
                "max_participants": booking.max_participants,
                "confirmed_participants": booking.confirmed_participants,
                "purpose": purpose_value,
                "group_type": booking.group_type,
                "is_owner": is_owner,
                "is_private": is_private,
                "can_view_private_details": can_view_private,
            }
        )
    return upcoming
