-- Rooms table
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.rooms (
    room_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL,
    building_code TEXT NOT NULL,
    floor SMALLINT NOT NULL,
    room_number SMALLINT NOT NULL,
    name TEXT,
    capacity SMALLINT NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'frei',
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

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.rooms TO swp_app_rw;
