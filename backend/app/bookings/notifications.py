from fastapi import BackgroundTasks

from backend.app.email.sender import send_email
from backend.db.models import RoomBooking, RoomBookingInvite
from backend.app.bookings.utils import format_local_dt

EMAIL_SENDER_NAME = "CampusSpace Team"

def queue_invite_notification_emails(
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
        start_label = format_local_dt(payload["start_min"])
        end_label = format_local_dt(payload["end_max"])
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


def queue_booking_cancellation_notification_emails(
    background_tasks: BackgroundTasks,
    cancelled_bookings: list[RoomBooking],
    cancelled_by_name: str,
    actor_user_id: int,
) -> None:
    grouped: dict[tuple[str, str], dict[str, object]] = {}

    for booking in cancelled_bookings:
        owner = booking.user
        if not owner or owner.id == actor_user_id or not owner.email:
            continue

        recurrence_key = str(booking.recurrence_id) if booking.recurrence_id else str(booking.booking_id)
        key = (owner.email, recurrence_key)
        if key not in grouped:
            grouped[key] = {
                "email": owner.email,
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
        start_label = format_local_dt(payload["start_min"])
        end_label = format_local_dt(payload["end_max"])
        term_count = int(payload["count"])

        if is_series:
            subject = "Deine Serienbuchung wurde storniert"
            text_body = (
                "Hallo,\n\n"
                f"deine Serienbuchung wurde von {cancelled_by_name} storniert.\n"
                f"Zweck: {purpose}\n"
                f"Raum: {room_code} (Gebaeude {building_code})\n"
                f"Zeitraum: {start_label} bis {end_label}\n"
                f"Betroffene Termine: {term_count}\n\n"
                "Diese E-Mail dient nur zur Information.\n\n"
                f"Viele Grüße\n{EMAIL_SENDER_NAME}"
            )
            html_body = f"""
                <p>Hallo,</p>
                <p>deine <strong>Serienbuchung</strong> wurde von {cancelled_by_name} storniert.</p>
                <p>
                  Zweck: {purpose}<br>
                  Raum: {room_code} (Gebaeude {building_code})<br>
                  Zeitraum: {start_label} bis {end_label}<br>
                  Betroffene Termine: {term_count}
                </p>
                <p>Diese E-Mail dient nur zur Information.</p>
                <p>Viele Grüße<br>{EMAIL_SENDER_NAME}</p>
            """.strip()
        else:
            subject = "Deine Buchung wurde storniert"
            text_body = (
                "Hallo,\n\n"
                f"deine Buchung wurde von {cancelled_by_name} storniert.\n"
                f"Zweck: {purpose}\n"
                f"Raum: {room_code} (Gebaeude {building_code})\n"
                f"Zeit: {start_label} bis {end_label}\n\n"
                "Diese E-Mail dient nur zur Information.\n\n"
                f"Viele Grüße\n{EMAIL_SENDER_NAME}"
            )
            html_body = f"""
                <p>Hallo,</p>
                <p>deine Buchung wurde von {cancelled_by_name} storniert.</p>
                <p>
                  Zweck: {purpose}<br>
                  Raum: {room_code} (Gebaeude {building_code})<br>
                  Zeit: {start_label} bis {end_label}
                </p>
                <p>Diese E-Mail dient nur zur Information.</p>
                <p>Viele Grüße<br>{EMAIL_SENDER_NAME}</p>
            """.strip()

        background_tasks.add_task(
            send_email,
            subject=subject,
            to_address=str(payload["email"]),
            html_body=html_body,
            text_body=text_body,
        )
