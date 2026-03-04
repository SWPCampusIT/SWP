CREATE ROLE swp_app_rw LOGIN PASSWORD 'coszof-nepre8-fAbqy';

GRANT USAGE ON SCHEMA public TO swp_app_rw;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO swp_app_rw;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO swp_app_rw;

-- User table required for authentication and authorization features.
-- Mirrors the SQLAlchemy model defined in backend/main.py.

CREATE TABLE IF NOT EXISTS public.users (
    id SERIAL PRIMARY KEY,
    email VARCHAR(255) NOT NULL,
    hashed_password VARCHAR(255) NOT NULL,
    first_name VARCHAR(100),
    last_name VARCHAR(100),
    is_active BOOLEAN NOT NULL DEFAULT FALSE, -- sperren von Nutzern ohne sie zu loeschen
    is_banned BOOLEAN NOT NULL DEFAULT FALSE,
    failed_login_attempts INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_users_email UNIQUE (email)
);

-- Ensure privileges include the new table for the app role. <= muss zusaetzlich inkludiert werden, da diese Rolle beim Anlegen nur Rechte auf die bereits existierenden Tabellen erhalten hat
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.users TO swp_app_rw;
GRANT USAGE, SELECT ON SEQUENCE users_id_seq TO swp_app_rw; -- <= Damit kann der User auf die Daten vom Datenbanksystem abrufen. Ist z.B. noetig um den Primary Key abzurufen, da dieser vorher im DB-System definiert/bei jedem anlegen erhoeht wird 

-- Rollen
CREATE TABLE IF NOT EXISTS public.roles (
    id SERIAL PRIMARY KEY,
    name VARCHAR(50) UNIQUE NOT NULL,
    description TEXT
);

-- Seed-Daten (Rollen) wurden in backend/SQL/db_constants_data.sql verschoben.

-- Zuordnung User <=> Rollen
CREATE TABLE IF NOT EXISTS public.user_roles (
    user_id INTEGER NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    role_id INTEGER NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, role_id)
);

--User/Cookie-Session fuer Login
CREATE TABLE IF NOT EXISTS public.sessions (
    id VARCHAR(128) PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Email-Verifizierungstokens
CREATE TABLE IF NOT EXISTS public.email_verifications (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    token VARCHAR(128) NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ
);

-- Professoren-Validierungstabelle
CREATE TABLE IF NOT EXISTS public.prof_validierung (
    id SERIAL PRIMARY KEY,
    full_name VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL,
    title VARCHAR(255),
    source_url VARCHAR(512) NOT NULL,
    scraped_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_prof_validierung_email UNIQUE (email)
);
ALTER TABLE public.prof_validierung OWNER TO swp_app_rw;

-- Passwort-Zuruecksetzen-Token
CREATE TABLE IF NOT EXISTS public.password_reset_tokens (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    token VARCHAR(128) NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ
);

-- Rooms table
--damit UIDs korrekt generiert werden koennen
CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'room_status') THEN
        CREATE TYPE room_status AS ENUM ('buchbar', 'reserviert', 'gesperrt', 'wartung');
    END IF;
END
$$;

CREATE TABLE IF NOT EXISTS public.rooms (
    room_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL,
    building_code TEXT NOT NULL,
    floor SMALLINT NOT NULL,
    room_number SMALLINT NOT NULL,
    name TEXT,
    capacity SMALLINT NOT NULL DEFAULT 0,
    status room_status NOT NULL DEFAULT 'buchbar',
    has_beamer BOOLEAN NOT NULL DEFAULT false,
    has_hdmi BOOLEAN NOT NULL DEFAULT false,
    has_hybrid BOOLEAN NOT NULL DEFAULT false,
    image_url TEXT,
    location_note TEXT,
    map_coordinates JSONB,
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_rooms_code UNIQUE (code)
);

CREATE TABLE IF NOT EXISTS public.building_hours (
    id SERIAL PRIMARY KEY,
    building_code TEXT NOT NULL,
    weekday SMALLINT NOT NULL CHECK (weekday BETWEEN 1 AND 7),
    open_time TIME NOT NULL,
    close_time TIME NOT NULL,
    CONSTRAINT uq_building_hours UNIQUE (building_code, weekday)
);

-- Seed-Daten (building_hours) wurden in backend/SQL/db_constants_data.sql verschoben.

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



-- Berechtigungen
-- Ensure privileges include the new table for the app role. <= muss zusaetzlich inkludiert werden, da diese Rolle beim Anlegen nur Rechte auf die bereits existierenden Tabellen erhalten hat
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.users TO swp_app_rw;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.roles TO swp_app_rw;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_roles TO swp_app_rw;
GRANT USAGE, SELECT ON SEQUENCE users_id_seq TO swp_app_rw; 
GRANT USAGE, SELECT ON SEQUENCE roles_id_seq TO swp_app_rw; -- <= Damit kann der User auf die Daten vom Datenbanksystem abrufen. Ist z.B. noetig um den Primary Key abzurufen, da dieser vorher im DB-System definiert/bei jedem anlegen erhoeht wird 
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.sessions TO swp_app_rw;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.email_verifications TO swp_app_rw;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.prof_validierung TO swp_app_rw;
GRANT USAGE, SELECT ON SEQUENCE prof_validierung_id_seq TO swp_app_rw;
GRANT USAGE, SELECT ON SEQUENCE email_verifications_id_seq TO swp_app_rw;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.password_reset_tokens TO swp_app_rw;
GRANT USAGE, SELECT ON SEQUENCE password_reset_tokens_id_seq TO swp_app_rw;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.rooms TO swp_app_rw;



CREATE OR REPLACE VIEW user_role_view AS
SELECT
    u.id         AS user_id,
    u.email      AS user_email,
    r.id         AS role_id,
    r.name       AS role_name,
    ur.assigned_at
FROM public.users u
JOIN public.user_roles ur ON u.id = ur.user_id
JOIN public.roles r       ON ur.role_id = r.id;


-- Seed-Daten (rooms) wurden in backend/SQL/db_constants_data.sql verschoben.
