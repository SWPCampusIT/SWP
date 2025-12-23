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

INSERT INTO public.roles (name, description) VALUES
    ('student', 'Standardrechte fuer Studierende'),
    ('faculty', 'Dozierendenrechte'),
    ('admin', 'Administrationsrechte'),
    ('prof', '"Professorenrechte"')
ON CONFLICT (name) DO NOTHING;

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

INSERT INTO public.building_hours (building_code, weekday, open_time, close_time) VALUES
    ('A', 1, '06:00', '21:00'),
    ('A', 2, '06:00', '21:00'),
    ('A', 3, '06:00', '21:00'),
    ('A', 4, '06:00', '21:00'),
    ('A', 5, '06:00', '21:00'),
    ('A', 6, '06:00', '18:00'),
    ('B', 1, '06:00', '21:00'),
    ('B', 2, '06:00', '21:00'),
    ('B', 3, '06:00', '21:00'),
    ('B', 4, '06:00', '21:00'),
    ('B', 5, '06:00', '21:00'),
    ('B', 6, '06:00', '18:00'),
    ('C', 1, '06:00', '21:00'),
    ('C', 2, '06:00', '21:00'),
    ('C', 3, '06:00', '21:00'),
    ('C', 4, '06:00', '21:00'),
    ('C', 5, '06:00', '21:00'),
    ('C', 6, '06:00', '18:00'),
    ('D', 1, '06:00', '21:00'),
    ('D', 2, '06:00', '21:00'),
    ('D', 3, '06:00', '21:00'),
    ('D', 4, '06:00', '21:00'),
    ('D', 5, '06:00', '21:00'),
    ('D', 6, '06:00', '18:00'),
    ('E', 1, '06:00', '21:00'),
    ('E', 2, '06:00', '21:00'),
    ('E', 3, '06:00', '21:00'),
    ('E', 4, '06:00', '21:00'),
    ('E', 5, '06:00', '21:00'),
    ('E', 6, '06:00', '18:00'),
    ('F', 1, '06:00', '21:00'),
    ('F', 2, '06:00', '21:00'),
    ('F', 3, '06:00', '21:00'),
    ('F', 4, '06:00', '21:00'),
    ('F', 5, '06:00', '21:00'),
    ('F', 6, '06:00', '18:00'),
    ('H', 1, '07:00', '21:00'),
    ('H', 2, '07:00', '21:00'),
    ('H', 3, '07:00', '21:00'),
    ('H', 4, '07:00', '21:00'),
    ('H', 5, '07:00', '21:00'),
    ('BlueBox', 1, '00:00', '24:00'),
    ('BlueBox', 2, '00:00', '24:00'),
    ('BlueBox', 3, '00:00', '24:00'),
    ('BlueBox', 4, '00:00', '24:00'),
    ('BlueBox', 5, '00:00', '24:00'),
    ('BlueBox', 6, '00:00', '24:00'),
    ('BlueBox', 7, '00:00', '24:00')
ON CONFLICT (building_code, weekday) DO NOTHING;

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


-- Insert HSBO rooms
-- Importiert nur die freigegebenen HSBO-Räume in public.rooms.
-- Voraussetzung: rooms-Tabelle existiert und pgcrypto ist aktiv.

WITH allowed(code_raw, seats) AS (
    VALUES
        ('LB-AK', 0),
        ('C0-09', 0),
        ('D2-25', 0),
        ('AWX-XX', 0),
        ('C5-06', 0),
        ('H4-02', 0),
        ('C5-15', 0),
        ('C1-08', 56),
        ('LB-QM', 0),
        ('LB-EE', 0),
        ('C3-15', 0),
        ('C6-17', 0),
        ('AW4-25', 0),
        ('C3-14', 20),
        ('LB-GE', 0),
        ('LB-PT', 0),
        ('C5-07', 0),
        ('LB-KP', 0),
        ('LB-CE', 0),
        ('B0-H1', 0),
        ('D2-29', 0),
        ('LB-WT', 0),
        ('LB-FT', 0),
        ('C4-08', 48),
        ('B0-H5', 0),
        ('LB-WM', 0),
        ('C5-11', 0),
        ('AW4-24', 0),
        ('D3-25', 0),
        ('B0-H6', 0),
        ('LB-FL', 0),
        ('AW1-39', 0),
        ('LB-KM', 0),
        ('LB-AI', 0),
        ('LB-KS', 0),
        ('LB-WK', 0),
        ('LB-SE', 0),
        ('D3-38', 0),
        ('AW2-35', 0),
        ('C4-20', 0),
        ('C5-14', 0),
        ('LB-CA', 0),
        ('C0-06', 15),
        ('LB-DS', 0),
        ('C2-24', 15),
        ('LB-PA', 0),
        ('LB-PV', 0),
        ('LB-FE', 0),
        ('LB-FV', 0),
        ('C6-07', 0),
        ('AW1-36', 0),
        ('AW01-36', 0),
        ('LB-CS', 0),
        ('C3-10', 52),
        ('C2-15', 0),
        ('A2-19', 0),
        ('D3-39', 0),
        ('D3-12', 0),
        ('H3-02', 0),
        ('LB-TH', 0),
        ('C3-09', 46),
        ('LB-GL', 0),
        ('C6-18', 0),
        ('LB-GM', 0),
        ('LB-DV', 0),
        ('LB-CM', 0),
        ('AW01-37', 0),
        ('LB-BV', 0),
        ('LB-MT', 0),
        ('AW01-39', 0),
        ('DVZ', 0),
        ('C6-13', 0),
        ('LB-TM', 0),
        ('A1-19', 0),
        ('C0-08', 60),
        ('LB-FBM', 0),
        ('H3-19', 0),
        ('LB-SA', 0),
        ('D3-14', 0),
        ('C4-19', 20),
        ('LB-FF', 0),
        ('AW3-34', 0),
        ('LB-TE', 0),
        ('LB-PL', 0),
        ('AW5-26', 0),
        ('LB-ME', 0),
        ('LB-ET', 0),
        ('LB-MA', 0),
        ('LB-EN', 0),
        ('C6-10', 0),
        ('LB-AT', 0),
        ('C0-07', 0),
        ('AW1-40', 0),
        ('H5-21', 0),
        ('B0-H4', 136),
        ('AW0-39', 0),
        ('B0-H8', 0),
        ('C3-13', 56),
        ('AW3-33', 0),
        ('AW01-38', 0),
        ('AW1-41', 0),
        ('LB-IR', 0),
        ('LB-SR', 0),
        ('CVH', 0),
        ('LB-IS', 0),
        ('AW3-35', 0),
        ('D3-32', 0),
        ('B0-06', 0),
        ('C1-06', 40),
        ('AVMZ', 0),
        ('D3-33', 0),
        ('C7-13', 0),
        ('LB-ER', 0),
        ('AW5-24', 0),
        ('D3-13', 0),
        ('B0-H7', 0),
        ('C4-16', 0),
        ('LB-MG', 0),
        ('C1-07', 30),
        ('LB-GI', 0),
        ('D3-32a', 0),
        ('D1-01', 0),
        ('LB-WE', 0),
        ('LB-ST', 0),
        ('C2-11', 52),
        ('C7-09', 0),
        ('C7-07', 0),
        ('LB-LO', 0),
        ('B0-H3', 0),
        ('C2-18', 58),
        ('D2-27', 0),
        ('C6-05', 0),
        ('A2-17', 0),
        ('LB-KA', 0),
        ('LB-PH', 0),
        ('AW2-34', 0),
        ('C7-19', 0),
        ('B0-H2, FB A', 0),
        ('D3-16', 0),
        ('AW4-23', 0),
        ('WEB', 0),
        ('LB-MS', 0),
        ('LB-SD', 0),
        ('D3-23', 0),
        ('D3-05', 0),
        ('AW0-38', 0),
        ('B0-H6, FB B', 0),
        ('LB-AU', 0),
        ('C5-19', 0),
        ('B0-H9', 0),
        ('LB-IF', 0),
        ('AW2-33', 0),
        ('C7-10', 0),
        ('D3-15', 0),
        ('C1-16', 42)
),
prepared AS (
    SELECT
        trim(code_raw) AS code,
        GREATEST(seats, 0) AS seats
    FROM allowed
)
INSERT INTO public.rooms (
    room_id,
    code,
    building_code,
    floor,
    room_number,
    name,
    capacity,
    status,
    has_beamer,
    has_hdmi,
    has_hybrid,
    image_url,
    location_note,
    map_coordinates,
    description,
    created_at,
    updated_at
)
SELECT
    gen_random_uuid(),
    code,
    CASE
        WHEN code ~ '^[A-Za-z]' THEN upper(substr(code, 1, 1))
        ELSE 'X'
    END,
    CASE
        WHEN substr(code, 2, 1) ~ '[0-9]' THEN substr(code, 2, 1)::int
        ELSE 0
    END,
    COALESCE(
        NULLIF(regexp_replace(split_part(code, '-', 2), '\D', '', 'g'), ''),
        '0'
    )::int,
    code,
    CASE WHEN seats > 0 THEN seats ELSE 20 END,
    'buchbar',
    true,
    true,
    true,
    NULL,
    NULL,
    NULL,
    'Importierte HSBO-Raumdaten',
    now(),
    now()
FROM prepared
WHERE code <> ''
  AND NOT EXISTS (SELECT 1 FROM public.rooms r WHERE r.code = prepared.code);

-- Dummy gesperrter Raum als Beispiel
INSERT INTO public.rooms (
    room_id,
    code,
    building_code,
    floor,
    room_number,
    name,
    capacity,
    status,
    has_beamer,
    has_hdmi,
    has_hybrid,
    image_url,
    location_note,
    map_coordinates,
    description,
    created_at,
    updated_at
)
VALUES (
    gen_random_uuid(),
    'X0-LOCK',
    'X',
    0,
    0,
    'Gesperrter Musterraum',
    20,
    'gesperrt',
    false,
    false,
    false,
    NULL,
    'Nur zur Demonstration',
    NULL,
    'Dummy-Raum für gesperrte Zustände',
    now(),
    now()
);
