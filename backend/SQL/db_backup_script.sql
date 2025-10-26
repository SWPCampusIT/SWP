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

-- Passwort-Zuruecksetzen-Token
CREATE TABLE IF NOT EXISTS public.password_reset_tokens (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    token VARCHAR(128) NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ
);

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
