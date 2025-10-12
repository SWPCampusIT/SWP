-- User table required for authentication and authorization features.
-- Mirrors the SQLAlchemy model defined in backend/main.py.

CREATE TABLE IF NOT EXISTS public.users (
    id SERIAL PRIMARY KEY,
    email VARCHAR(255) NOT NULL,
    hashed_password VARCHAR(255) NOT NULL,
    role VARCHAR(16) NOT NULL CHECK (role IN ('student', 'faculty', 'admin')),
    first_name VARCHAR(100),
    last_name VARCHAR(100),
    is_active BOOLEAN NOT NULL DEFAULT TRUE, --sperren von Nutzern ohne Sie zu löschen
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_users_email UNIQUE (email)
);

-- Ensure privileges include the new table for the app role. <= muss zusätzlich inkludiert werden, da diese Rolle beim Anlegen nur Rechte auf die bereits existierenden Tabellen erhalten hat
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.users TO swp_app_rw;
GRANT USAGE, SELECT ON SEQUENCE users_id_seq TO swp_app_rw; -- <= Damit kann der User auf die Daten vom Datenbanksystem abrufen. Ist z.B. nötig um den Primary Key abzurufen, da dieser vorher im DB-System definiert/bei jedem anlegen erhöht wird 


/*#AKTUELLE TABELLEN#*/
-- Users
CREATE TABLE IF NOT EXISTS public.users (
    id SERIAL PRIMARY KEY,
    email VARCHAR(255) NOT NULL,
    hashed_password VARCHAR(255) NOT NULL,
    first_name VARCHAR(100),
    last_name VARCHAR(100),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_users_email UNIQUE (email)
);

-- Rollen
CREATE TABLE IF NOT EXISTS public.roles (
    id SERIAL PRIMARY KEY,
    name VARCHAR(50) UNIQUE NOT NULL,
    description TEXT
);

INSERT INTO public.roles (name, description) VALUES
    ('student', 'Standardrechte für Studierende'),
    ('faculty', 'Dozierendenrechte'),
    ('admin', 'Administrationsrechte')
ON CONFLICT (name) DO NOTHING;

-- Zuordnung User ↔ Rollen
CREATE TABLE IF NOT EXISTS public.user_roles (
    user_id INTEGER NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    role_id INTEGER NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, role_id)
);

-- Berechtigungen
-- Ensure privileges include the new table for the app role. <= muss zusätzlich inkludiert werden, da diese Rolle beim Anlegen nur Rechte auf die bereits existierenden Tabellen erhalten hat
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.users TO swp_app_rw;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.roles TO swp_app_rw;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_roles TO swp_app_rw;
GRANT USAGE, SELECT ON SEQUENCE users_id_seq TO swp_app_rw; 
GRANT USAGE, SELECT ON SEQUENCE roles_id_seq TO swp_app_rw; -- <= Damit kann der User auf die Daten vom Datenbanksystem abrufen. Ist z.B. nötig um den Primary Key abzurufen, da dieser vorher im DB-System definiert/bei jedem anlegen erhöht wird 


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
