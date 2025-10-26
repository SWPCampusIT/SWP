-- User table required for authentication and authorization features.
-- Mirrors the SQLAlchemy model defined in backend.db.models.

CREATE TABLE IF NOT EXISTS public.users (
    id SERIAL PRIMARY KEY,
    email VARCHAR(255) NOT NULL,
    hashed_password VARCHAR(255) NOT NULL,
    first_name VARCHAR(100),
    last_name VARCHAR(100),
    is_active BOOLEAN NOT NULL DEFAULT FALSE, -- stays inactive until email confirmation
    is_banned BOOLEAN NOT NULL DEFAULT FALSE, -- manual ban flag independent of confirmation
    failed_login_attempts INTEGER NOT NULL DEFAULT 0, -- counts consecutive failed logins
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_users_email UNIQUE (email)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.users TO swp_app_rw;
GRANT USAGE, SELECT ON SEQUENCE users_id_seq TO swp_app_rw; -- allow ID retrieval via sequence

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
    ('prof', 'Professorenrechte')
ON CONFLICT (name) DO NOTHING;

-- Zuordnung User <-> Rollen
CREATE TABLE IF NOT EXISTS public.user_roles (
    user_id INTEGER NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    role_id INTEGER NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, role_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.roles TO swp_app_rw;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_roles TO swp_app_rw;
GRANT USAGE, SELECT ON SEQUENCE roles_id_seq TO swp_app_rw;

-- Email-Verifizierungstokens
CREATE TABLE IF NOT EXISTS public.email_verifications (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    token VARCHAR(128) NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ
);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.email_verifications TO swp_app_rw;
GRANT USAGE, SELECT ON SEQUENCE email_verifications_id_seq TO swp_app_rw;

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

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.prof_validierung TO swp_app_rw;
GRANT USAGE, SELECT ON SEQUENCE prof_validierung_id_seq TO swp_app_rw;


-- Passwort-Zuruecksetzen-Token
CREATE TABLE IF NOT EXISTS public.password_reset_tokens (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    token VARCHAR(128) NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ
);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.password_reset_tokens TO swp_app_rw;
GRANT USAGE, SELECT ON SEQUENCE password_reset_tokens_id_seq TO swp_app_rw;
