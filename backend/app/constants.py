import os
from zoneinfo import ZoneInfo

# Gemeinsame Statusdefinitionen
BOOKING_STATUSES = {
    "confirmed": "confirmed",
    "cancelled": "cancelled",
    "rejected": "rejected",
}

BOOKING_INVITE_STATUSES = {
    "pending": "pending",
    "accepted": "accepted",
    "cancelled": "cancelled",
}

ROOM_STATUSES = {
    "buchbar": "buchbar",
    "reserviert": "reserviert",
    "gesperrt": "gesperrt",
    "wartung": "wartung",
}

UNBOOKABLE_ROOM_STATES = {ROOM_STATUSES["gesperrt"], ROOM_STATUSES["wartung"], ROOM_STATUSES["reserviert"]}
CANCELLED_BOOKING_STATES = {
    BOOKING_STATUSES["cancelled"],
    BOOKING_STATUSES["rejected"],
}

# Allgemeine Konfigurationswerte für Buchungen
STUDENT_MAX_DURATION_HOURS = int(os.getenv("STUDENT_MAX_DURATION_HOURS", "24"))
BOOKING_TIMEZONE = os.getenv("BOOKING_TIMEZONE", "Europe/Berlin")
LOCAL_TZ = ZoneInfo(BOOKING_TIMEZONE)
MAX_INVITE_FACTOR = int(os.getenv("MAX_INVITE_FACTOR", "4"))
STUDENT_MAX_ACTIVE_BOOKINGS = int(os.getenv("STUDENT_MAX_ACTIVE_BOOKINGS", "5"))
MAX_RECURRENCE_MONTHS = int(os.getenv("MAX_RECURRENCE_MONTHS", "6"))
RECURRING_PRIVILEGED_ROLES = {"admin", "faculty", "prof"}
