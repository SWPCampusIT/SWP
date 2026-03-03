from datetime import datetime, time, timedelta, date

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload

from backend.db.session import get_session
from backend.db.models import Room, BuildingHours, RoomBooking, User
from backend.app.models import (
    RoomOut,
    RoomListResponse,
    RoomDetailResponse,
    BuildingHoursOut,
    RoomCreateIn,
)
from backend.app.constants import CANCELLED_BOOKING_STATES, LOCAL_TZ, UNBOOKABLE_ROOM_STATES
from backend.app.auth.router import optional_session, require_session
from backend.app.bookings.policy import BookingPolicy

router = APIRouter()

def _ensure_admin(user_obj: User) -> None:
    policy = BookingPolicy(user_obj)
    policy.check_admin_permissions()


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

    room = Room(
        code=payload.code,
        building_code=payload.building_code,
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
        .options(joinedload(RoomBooking.user).joinedload(User.roles))
        .filter(RoomBooking.room_id == room.room_id)
        .filter(~RoomBooking.status.in_(CANCELLED_BOOKING_STATES))
        .filter(RoomBooking.start_time >= week_start)
        .filter(RoomBooking.start_time < week_end)
        .order_by(RoomBooking.start_time.asc())
        .all()
    )

    policy = BookingPolicy(current_user)
    viewer_is_privileged = policy.can_manage_rooms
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
