from datetime import datetime, date
from uuid import UUID

from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from backend.app.constants import BOOKING_INVITE_STATUSES, BOOKING_STATUSES, LOCAL_TZ
from backend.db.models import RoomBooking, RoomBookingInvite, User


def combine_datetime(base: datetime, time_value) -> datetime:
    combined = datetime.combine(base.date(), time_value)
    # align timezone with incoming datetime (FastAPI expects tz-aware values)
    if base.tzinfo:
        return combined.replace(tzinfo=base.tzinfo)
    return combined


def to_local_timezone(moment: datetime) -> datetime:
    if moment.tzinfo is None:
        return moment.replace(tzinfo=LOCAL_TZ)
    return moment.astimezone(LOCAL_TZ)


def normalize_email(value: str) -> str:
    return value.strip().lower()


def display_name(user: User) -> str:
    full_name = " ".join(filter(None, [user.first_name, user.last_name])).strip()
    return full_name or user.email


def format_local_dt(value: datetime) -> str:
    localized = to_local_timezone(value)
    return localized.strftime("%d.%m.%Y %H:%M")


def get_series_window(db: Session, recurrence_id: UUID) -> tuple[datetime | None, datetime | None]:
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


def get_invite_by_code(db: Session, invite_code: UUID) -> RoomBookingInvite | None:
    return (
        db.query(RoomBookingInvite)
        .options(joinedload(RoomBookingInvite.booking).joinedload(RoomBooking.room))
        .filter(RoomBookingInvite.invite_code == invite_code)
        .first()
    )


def cancel_booking(booking: RoomBooking, new_status: str | None = None) -> None:
    target_status = new_status or BOOKING_STATUSES["cancelled"]
    booking.status = target_status
    booking.updated_at = datetime.now(tz=LOCAL_TZ)
    for invite in booking.invites:
        invite.status = BOOKING_INVITE_STATUSES["cancelled"]
