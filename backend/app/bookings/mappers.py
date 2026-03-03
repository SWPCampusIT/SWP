from typing import List
from uuid import UUID

from backend.app.bookings.utils import normalize_email
from backend.app.models import (
    BookingInviteOut,
    BookingInviteSummaryOut,
    RoomBookingOut,
    RoomOut,
)
from backend.db.models import RoomBooking, RoomBookingInvite, User


def normalize_invite_payload(invite_payload) -> RoomBookingInvite:
    email = str(invite_payload.email).strip().lower()
    name = invite_payload.full_name.strip() if invite_payload.full_name else None
    return RoomBookingInvite(invitee_email=email, invitee_name=name)


def participant_status_for_user(booking: RoomBooking, user: User) -> str | None:
    if booking.user_id == user.id:
        return None
    normalized = normalize_email(user.email)
    for invite in booking.invites:
        if invite.invitee_email == normalized:
            return invite.status
    return None


def booking_to_response(
    booking: RoomBooking,
    participant_status: str | None = None,
    skipped_invites: List[str] | None = None,
) -> RoomBookingOut:
    room_payload = RoomOut.model_validate(booking.room, from_attributes=True)
    recurring_note = None
    if booking.recurrence_id and booking.recurrence_end:
        recurring_note = f"Regelmäßige Buchung bis {booking.recurrence_end.date().isoformat()}"
    invite_payloads: List[BookingInviteOut] = []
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


def invite_to_summary(invite: RoomBookingInvite) -> BookingInviteSummaryOut:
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
