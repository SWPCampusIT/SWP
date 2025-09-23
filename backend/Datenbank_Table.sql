--test
-- Tabelle für Benutzer
CREATE TABLE benutzer (
    id SERIAL PRIMARY KEY,
    benutzername VARCHAR(50) NOT NULL UNIQUE,
    passwort_hash VARCHAR(255) NOT NULL,
    email VARCHAR(100) NOT NULL UNIQUE,
    erstellt_am TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Tabelle für Rollen (z.B. Admin, Nutzer)
CREATE TABLE rollen (
    id SERIAL PRIMARY KEY,
    rollenname VARCHAR(50) NOT NULL UNIQUE
);

-- Verknüpfungstabelle für Benutzer und Rollen
CREATE TABLE benutzer_rolle (
    benutzer_id INTEGER REFERENCES benutzer(id) ON DELETE CASCADE,
    rollen_id INTEGER REFERENCES rollen(id) ON DELETE CASCADE,
    PRIMARY KEY (benutzer_id, rollen_id)
);

-- Tabelle für Einträge/Posts (z.B. für ein Forum oder Blog)
CREATE TABLE eintraege (
    id SERIAL PRIMARY KEY,
    titel VARCHAR(200) NOT NULL,
    inhalt TEXT NOT NULL,
    benutzer_id INTEGER REFERENCES benutzer(id) ON DELETE SET NULL,
    erstellt_am TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Tabelle für Kommentare zu Einträgen
CREATE TABLE kommentare (
    id SERIAL PRIMARY KEY,
    eintrag_id INTEGER REFERENCES eintraege(id) ON DELETE CASCADE,
    benutzer_id INTEGER REFERENCES benutzer(id) ON DELETE SET NULL,
    kommentar TEXT NOT NULL,
    erstellt_am TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Tabelle für Einstellungen (z.B. Frontend-Konfiguration)
CREATE TABLE einstellungen (
    id SERIAL PRIMARY KEY,
    schluessel VARCHAR(100) NOT NULL UNIQUE,
    wert TEXT
);
