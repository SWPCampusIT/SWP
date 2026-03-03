-- Booking tables und enums
CREATE EXTENSION IF NOT EXISTS pgcrypto;

--Da Statisch sind nur Enums nötig
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'booking_status') THEN
        CREATE TYPE booking_status AS ENUM ('confirmed', 'cancelled', 'rejected');
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'booking_invite_status') THEN
        CREATE TYPE booking_invite_status AS ENUM ('pending', 'accepted', 'cancelled');
    ELSE
        -- Remove 'declined' if it exists
        IF EXISTS (SELECT 1 FROM pg_enum WHERE enumlabel = 'declined' AND enumtypid = 'booking_invite_status'::regtype) THEN
            ALTER TYPE booking_invite_status RENAME TO booking_invite_status_old;
            CREATE TYPE booking_invite_status AS ENUM ('pending', 'accepted', 'cancelled');
            ALTER TABLE room_booking_invites
                ALTER COLUMN status TYPE booking_invite_status USING status::text::booking_invite_status;
            DROP TYPE booking_invite_status_old;
        END IF;
    END IF;
END
$$;

CREATE TABLE IF NOT EXISTS public.room_bookings (
    booking_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id UUID NOT NULL REFERENCES public.rooms(room_id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    start_time TIMESTAMPTZ NOT NULL,
    end_time TIMESTAMPTZ NOT NULL,
    purpose VARCHAR(255) NOT NULL,
    description TEXT,
    group_type VARCHAR(50) NOT NULL,
    max_participants INTEGER NOT NULL,
    confirmed_participants INTEGER NOT NULL DEFAULT 1,
    status booking_status NOT NULL DEFAULT 'confirmed',
    recurrence_id UUID NULL,
    recurrence_end TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indizes für häufige Abfragen, um schnellere Abfragen zu ermöglichen
CREATE INDEX IF NOT EXISTS idx_room_bookings_room_period
    ON public.room_bookings (room_id, start_time, end_time);
CREATE INDEX IF NOT EXISTS idx_room_bookings_user
    ON public.room_bookings (user_id, start_time DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.room_bookings TO swp_app_rw;

CREATE TABLE IF NOT EXISTS public.room_booking_invites (
    invite_id SERIAL PRIMARY KEY,
    booking_id UUID NOT NULL REFERENCES public.room_bookings(booking_id) ON DELETE CASCADE,
    invitee_email VARCHAR(255) NOT NULL,
    invitee_name VARCHAR(255),
    invite_code UUID NOT NULL DEFAULT gen_random_uuid(),
    status booking_invite_status NOT NULL DEFAULT 'pending',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_room_booking_invites_email
    ON public.room_booking_invites (invitee_email);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.room_booking_invites TO swp_app_rw;
GRANT USAGE, SELECT ON SEQUENCE room_booking_invites_invite_id_seq TO swp_app_rw;
