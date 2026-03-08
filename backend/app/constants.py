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
BOOKING_TIMEZONE = os.getenv("BOOKING_TIMEZONE", "Europe/Berlin")
LOCAL_TZ = ZoneInfo(BOOKING_TIMEZONE)
MAX_RECURRENCE_MONTHS = int(os.getenv("MAX_RECURRENCE_MONTHS", "6"))
EMAIL_SENDER_NAME = os.getenv("EMAIL_SENDER_NAME", "CampusSpace Team")

# Konfiguration der Rollen-Rechte (Priority: hoeher schlaegt niedriger)
BOOKING_ROLE_CONFIG = {
    "admin": {
        "priority": 100,
        "max_duration": None,
        "max_active_bookings": None,
        "can_recur": True,
        "can_invite_external": True,
        "view_all": True,
        "can_book_courses": True,
        "can_manage_rooms": True,
        "can_exceed_room_capacity": True,
        "invite_capacity_factor": int(os.getenv("ADMIN_INVITE_CAPACITY_FACTOR", "4")),
    },
    "prof": {
        "priority": 50,
        "max_duration": None,
        "max_active_bookings": None,
        "can_recur": True,
        "can_invite_external": True,
        "view_all": False,
        "can_book_courses": True,
        "can_exceed_room_capacity": True,
        "invite_capacity_factor": int(os.getenv("PROF_INVITE_CAPACITY_FACTOR", "4")),
    },
    "faculty": {
        "priority": 40,
        "max_duration": int(os.getenv("FACULTY_MAX_DURATION_HOURS", "8")),
        "max_active_bookings": int(os.getenv("FACULTY_MAX_ACTIVE_BOOKINGS", "5")),
        "can_recur": True,
        "can_invite_external": True,
        "view_all": False,
        "can_book_courses": True,
        "can_exceed_room_capacity": True,
        "invite_capacity_factor": int(os.getenv("FACULTY_INVITE_CAPACITY_FACTOR", "4")),
    },
    "student": {
        "priority": 10,
        "max_duration": int(os.getenv("STUDENT_MAX_DURATION_HOURS", "4")),
        "max_active_bookings": int(os.getenv("STUDENT_MAX_ACTIVE_BOOKINGS", "3")),
        "can_recur": False,
        "can_invite_external": False,
        "view_all": False,
        "can_book_courses": False,
        "can_exceed_room_capacity": False,
        "invite_capacity_factor": 1,
    },
}
