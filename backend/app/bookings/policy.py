from datetime import datetime
from fastapi import HTTPException, status
from backend.db.models import User
from backend.app.constants import BOOKING_ROLE_CONFIG

"""
In Buchungsrouten wird pro Request eine policy = BookingPolicy(user) Instanz erstellt, die die Berechtigungen des Users zusammenfasst.
Die Policy-Instanz hat Methoden, um die Berechtigungen zu checken, z.B. ob der User eine Buchung bearbeiten darf 
oder ob er die Anzahl seiner aktiven Buchungen überschritten hat.
"""

class BookingPolicy:
    def __init__(self, user: User):
        self.user = user
        self.roles = self._get_roles()
        self.config = self._get_config()

    # Alle Rollen des Users sammeln (z.B. "admin", "prof", "student"), Normalisierung: trim + lower
    def _get_roles(self):
        if not self.user:
            return set()
        roles = set()
        for role in self.user.roles:
            if not role or not role.name:
                continue
            normalized = role.name.strip().lower()
            roles.add(normalized)
        return roles

    # Best Dictonary aus den Rollen des Users ziehen, um damit die Prio herauszufinden. Default: Student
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

    # Methoden um die Berechtigungen zu checken, z.B. ob der User eine Buchung bearbeiten darf oder ob er die Anzahl seiner aktiven Buchungen überschritten hat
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

    def check_manage_rooms_permission(self):
        """Raises 403 if the user lacks administrative permissions for room management."""
        if not self.can_manage_rooms:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                "Nur priviligierte Benutzer dürfen diese Aktion ausführen. Bitte an den Support wenden!"
            )

    # Validierung der Buchungsanfrage, z.B. ob die Dauer die erlaubte Maximaldauer für die Rolle überschreitet oder ob der User Kursveranstaltungen buchen darf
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
    # Validierung Anzahl aktiver Buchungen
    def check_active_limit(self, current_count: int):
        limit = self.config.get("max_active_bookings")
        if limit is not None and current_count > limit:
             raise HTTPException(
                 status.HTTP_400_BAD_REQUEST, 
                 f"Maximale Anzahl aktiver Buchungen ({limit}) erreicht."
             )

    # Überprüfen ob die Buchung anderer User bearbeitet/gelöscht werden darf (Konfliktlösung)
    def can_override(self, other_user: User) -> bool:
        """
        Regel: Eigene Priority muss Höher sein als die des anderen.
        Gleichstand (z.B. Prof vs Prof) reicht NICHT zum ausschließen.
        """
        if not other_user:
            return True # Falls Zombies entstehen, können diese überschrieben werden
        other_policy = BookingPolicy(other_user)
        return self.priority > other_policy.priority

    # Überprüfen ob gelöscht werden darf!
    def can_edit_booking(self, booking_owner_id: int, booking_owner: User) -> bool:
        """
        Prüft ob dieser User eine Buchung stornieren darf.
        Regel: Eigene Buchung ODER höhere Prio als der Owner.
        """
        if self.user.id == booking_owner_id:
            return True
        
        # Admin/Prof darf Buchungen von niedrigeren Rängen bearbeiten
        return self.can_override(booking_owner)
