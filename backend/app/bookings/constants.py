import os
from zoneinfo import ZoneInfo

# Allgemeine Konfigurationswerte für Buchungen
UNBOOKABLE_ROOM_STATES = {"gesperrt", "wartung"}
CANCELLED_BOOKING_STATES = {"cancelled", "rejected"}
STUDENT_MAX_DURATION_HOURS = int(os.getenv("STUDENT_MAX_DURATION_HOURS", "24"))
BOOKING_TIMEZONE = os.getenv("BOOKING_TIMEZONE", "Europe/Berlin")
LOCAL_TZ = ZoneInfo(BOOKING_TIMEZONE)
