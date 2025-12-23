from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
    func,
    text,
    JSON,
    Enum,
    Time,
    SmallInteger,
)
from sqlalchemy.orm import relationship
from sqlalchemy.dialects.postgresql import UUID

from .session import Base

class User(Base):
    __tablename__ = "users"
    __table_args__ = (UniqueConstraint("email", name="uq_users_email"),)

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), nullable=False)
    hashed_password = Column(String(255), nullable=False)
    first_name = Column(String(100))
    last_name = Column(String(100))
    is_active = Column(Boolean, nullable=False, server_default=text("FALSE"))
    is_banned = Column(Boolean, nullable=False, server_default=text("FALSE"))
    failed_login_attempts = Column(Integer, nullable=False, server_default=text("0"))
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    roles = relationship("Role", secondary="user_roles", back_populates="users", lazy="joined")
    email_verifications = relationship(
        "EmailVerification",
        back_populates="user",
        cascade="all, delete-orphan",
    )

    password_reset_tokens = relationship(
        "PasswordResetToken",
        back_populates="user",
        cascade="all, delete-orphan",
    )
    room_bookings = relationship("RoomBooking", back_populates="user")


class Role(Base):
    __tablename__ = "roles"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(50), unique=True, nullable=False)
    description = Column(String)

    users = relationship("User", secondary="user_roles", back_populates="roles")

class UserRole(Base):
    __tablename__ = "user_roles"

    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    role_id = Column(Integer, ForeignKey("roles.id", ondelete="CASCADE"), primary_key=True)
    assigned_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

class UserSession(Base):
    __tablename__ = "sessions"

    id = Column(String(128), primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    last_seen = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

class ProfessorValidation(Base):
    __tablename__ = "prof_validierung"
    __table_args__ = (UniqueConstraint("email", name="uq_prof_validierung_email"),)

    id = Column(Integer, primary_key=True, index=True)
    full_name = Column(String(255), nullable=False)
    email = Column(String(255), nullable=False, index=True)
    title = Column(String(255))
    source_url = Column(String(512), nullable=False)
    scraped_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)


class EmailVerification(Base):
    __tablename__ = "email_verifications"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token = Column(String(128), unique=True, nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    consumed_at = Column(DateTime(timezone=True))

    user = relationship("User", back_populates="email_verifications")


class PasswordResetToken(Base):
    __tablename__ = "password_reset_tokens"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token = Column(String(128), unique=True, nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    consumed_at = Column(DateTime(timezone=True))

    user = relationship("User", back_populates="password_reset_tokens")


class Room(Base):
    __tablename__ = "rooms"

    room_id = Column(UUID(as_uuid=True), primary_key=True, server_default=func.gen_random_uuid())
    code = Column(String(50), nullable=False, unique=True, index=True)
    building_code = Column(String(10), nullable=False)
    floor = Column(Integer, nullable=False)
    room_number = Column(Integer, nullable=False)
    name = Column(String(100))
    capacity = Column(Integer, nullable=False, server_default=text("0"))
    status = Column(
        Enum("buchbar", "reserviert", "gesperrt", "wartung", name="room_status", create_type=False),
        nullable=False,
        server_default=text("'buchbar'"),
    )
    has_beamer = Column(Boolean, nullable=False, server_default=text("TRUE"))
    has_hdmi = Column(Boolean, nullable=False, server_default=text("TRUE"))
    has_hybrid = Column(Boolean, nullable=False, server_default=text("FALSE"))
    image_url = Column(String)
    location_note = Column(String)
    map_coordinates = Column(JSON)
    description = Column(String)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)
    bookings = relationship("RoomBooking", back_populates="room", cascade="all, delete-orphan")


class BuildingHours(Base):
    __tablename__ = "building_hours"

    id = Column(Integer, primary_key=True)
    building_code = Column(String(50), nullable=False, index=True)
    weekday = Column(SmallInteger, nullable=False)  # 1 = Montag ... 7 = Sonntag
    open_time = Column(Time, nullable=False)
    close_time = Column(Time, nullable=False)


class RoomBooking(Base):
    __tablename__ = "room_bookings"

    booking_id = Column(UUID(as_uuid=True), primary_key=True, server_default=func.gen_random_uuid())
    room_id = Column(UUID(as_uuid=True), ForeignKey("rooms.room_id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    start_time = Column(DateTime(timezone=True), nullable=False, index=True)
    end_time = Column(DateTime(timezone=True), nullable=False, index=True)
    purpose = Column(String(255), nullable=False)
    description = Column(String)
    group_type = Column(String(50), nullable=False)
    max_participants = Column(Integer, nullable=False)
    confirmed_participants = Column(Integer, nullable=False, server_default=text("1"))
    status = Column(
        Enum(
            "confirmed",
            "cancelled",
            "rejected",
            name="booking_status",
            create_type=False,
        ),
        nullable=False,
        server_default=text("'confirmed'"),
    )
    recurrence_id = Column(UUID(as_uuid=True), nullable=True, index=True)
    recurrence_end = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    room = relationship("Room", back_populates="bookings", lazy="joined")
    user = relationship("User", back_populates="room_bookings")
    invites = relationship("RoomBookingInvite", back_populates="booking", cascade="all, delete-orphan", lazy="joined")


class RoomBookingInvite(Base):
    __tablename__ = "room_booking_invites"

    invite_id = Column(Integer, primary_key=True, index=True)
    booking_id = Column(UUID(as_uuid=True), ForeignKey("room_bookings.booking_id", ondelete="CASCADE"), nullable=False)
    invitee_email = Column(String(255), nullable=False, index=True)
    invitee_name = Column(String(255))
    invite_code = Column(UUID(as_uuid=True), nullable=False, server_default=func.gen_random_uuid())
    status = Column(
        Enum("pending", "accepted", "cancelled", name="booking_invite_status", create_type=False),
        nullable=False,
        server_default=text("'pending'"),
    )
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    booking = relationship("RoomBooking", back_populates="invites")
