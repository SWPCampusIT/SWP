from datetime import datetime
from fastapi import HTTPException, status
from backend.db.models import User
from backend.app.constants import BOOKING_ROLE_CONFIG

ROLE_ALIASES = {
    "fac": "faculty",
}


class BookingPolicy:
    def __init__(self, user: User):
        self.user = user
        self.roles = self._get_roles()
        self.config = self._get_config()

    def _get_roles(self):
        if not self.user:
            return set()
        roles = set()
        for role in self.user.roles:
            if not role or not role.name:
                continue
            normalized = role.name.strip().lower()
            roles.add(ROLE_ALIASES.get(normalized, normalized))
        return roles

    def _get_config(self):
        # Standard: Student
        best_config = BOOKING_ROLE_CONFIG["student"]
        max_prio = -1

        # Wir suchen die Konfiguration mit der hoechsten Prioritaet fuer die Rollen des Users
        found_higher = False
        for role_name, config in BOOKING_ROLE_CONFIG.items():
            if role_name in self.roles:
                if config["priority"] > max_prio:
                    max_prio = config["priority"]
                    best_config = config
                    found_higher = True
        
        return best_config

    @property
    def priority(self) -> int:
        return self.config["priority"]

    @property
    def can_view_all(self) -> bool:
        return self.config.get("view_all", False)

    @property
    def can_recur(self) -> bool:
        return self.config.get("can_recur", False)

    @property
    def can_invite_external(self) -> bool:
        return self.config.get("can_invite_external", False)

    @property
    def can_book_courses(self) -> bool:
        return self.config.get("can_book_courses", False)

    @property
    def can_manage_rooms(self) -> bool:
        """Indicates if the user has administrative rights to manage rooms."""
        return self.config.get("can_manage_rooms", False)

    @property
    def can_exceed_room_capacity(self) -> bool:
        return self.config.get("can_exceed_room_capacity", False)

    @property
    def invite_capacity_factor(self) -> int:
        raw = self.config.get("invite_capacity_factor", 1)
        try:
            parsed = int(raw)
        except (TypeError, ValueError):
            parsed = 1
        return parsed if parsed > 0 else 1

    def check_admin_permissions(self):
        """Raises 403 if the user lacks administrative permissions for room management."""
        if not self.can_manage_rooms:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                "Nur Admins dürfen diese Aktion ausführen."
            )

    def validate_request(self, start: datetime, end: datetime, group_type: str | None = None):
        # Duration Check
        max_hours = self.config.get("max_duration")
        if max_hours:
            duration = (end - start).total_seconds() / 3600
            if duration > max_hours:
                 raise HTTPException(
                     status.HTTP_400_BAD_REQUEST, 
                     f"Maximale Buchungsdauer für Ihre Rolle: {max_hours} Stunden."
                 )
        
        # Course Booking Check
        if group_type == "course" and not self.can_book_courses:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                "Ihre Rolle berechtigt nicht zum Buchen von Kursveranstaltungen."
            )

    def check_active_limit(self, current_count: int):
        limit = self.config.get("max_active_bookings")
        if limit is not None and current_count > limit:
             raise HTTPException(
                 status.HTTP_400_BAD_REQUEST, 
                 f"Maximale Anzahl aktiver Buchungen ({limit}) erreicht."
             )

    def can_override(self, other_user: User) -> bool:
        """
        Prueft ob dieser User einen anderen User 'ueberstimmen' darf (fuer Konfliktlösung).
        Regel: Eigene Priority muss HEHER sein als die des anderen.
        Gleichstand (z.B. Prof vs Prof) reicht NICHT zum Kicken.
        """
        if not other_user:
            return True # Zombies koennen ueberschrieben werden
        other_policy = BookingPolicy(other_user)
        return self.priority > other_policy.priority

    def can_edit_booking(self, booking_owner_id: int, booking_owner: User) -> bool:
        """
        Prueft ob dieser User eine Buchung bearbeiten/stornieren darf.
        Regel: Eigene Buchung ODER hoehere Prioritaet als der Owner.
        """
        if self.user.id == booking_owner_id:
            return True
        
        # Admin/Prof darf Buchungen von niedrigeren Rängen bearbeiten
        return self.can_override(booking_owner)
