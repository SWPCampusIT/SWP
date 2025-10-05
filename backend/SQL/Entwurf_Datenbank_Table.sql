-- Tabelle für Benutzer
-- ACHTUNG: Nur Hochschul-Mailadressen zulassen! Siehe Hinweise von Anja Tenberger. 
-- HINWEIS: Falls ein externes Authentifizierungsprotokoll (z.B. Moodle) verwendet wird, könnten hier nur User-IDs gespeichert werden.
-- Am 29.09.2025 von Eyad bearbeitet
CREATE TABLE benutzer (
    id SERIAL PRIMARY KEY,
    -- Wenn Authentifizierung über externes System (z.B. Moodle), kann benutzername optional sein
    benutzername VARCHAR(50) UNIQUE,
    passwort_hash VARCHAR(255),
    email VARCHAR(100) NOT NULL UNIQUE CHECK (email ~* '^[a-zA-Z0-9._%+-]+@stud\.hs-bochum\.de$|^[a-zA-Z0-9._%+-]+@hs-bochum\.de$'),
    erstellt_am TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    externer_user_id VARCHAR(100) -- z.B. Moodle-ID, falls Authentifizierung extern erfolgt
);
--Am 29.09.2025 von Eyad Tabelle für Rollen (z.B. Admin, Nutzer, Verwaltung, Student, Professor/in)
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

-- Tabelle für RäumeAm 29.09.2025 von Eyad bearbeitet
CREATE TABLE raeume (
    id SERIAL PRIMARY KEY,
    raumname VARCHAR(100) NOT NULL UNIQUE,
    gebaeude VARCHAR(100),
    kapazitaet INTEGER,
    lageplan BYTEA, -- Möglichkeit, einen Lageplan (z.B. Bild) zu speichern
    beschreibung TEXT
);

-- Tabelle für Buchungen (z.B. Raumreservierungen)Am 29.09.2025 von Eyad bearbeitet
CREATE TABLE buchungen (
    id SERIAL PRIMARY KEY,
    raum_id INTEGER REFERENCES raeume(id) ON DELETE CASCADE,
    benutzer_id INTEGER REFERENCES benutzer(id) ON DELETE SET NULL,
    startzeit TIMESTAMP NOT NULL,
    endzeit TIMESTAMP NOT NULL,
    status VARCHAR(50) DEFAULT 'angefragt', -- z.B. angefragt, bestätigt, abgelehnt
    erstellt_am TIMESTAMP DEFAULT CURRENT_TIMESTAMP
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

-- Tabelle für Bestätigungsmails (z.B. für Login/Registrierung) Am 29.09.2025 von Eyad bearbeitet
CREATE TABLE bestaetigungsmails (
    id SERIAL PRIMARY KEY,
    benutzer_id INTEGER REFERENCES benutzer(id) ON DELETE CASCADE,
    token VARCHAR(255) NOT NULL UNIQUE,
    erstellt_am TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    verwendet BOOLEAN DEFAULT FALSE
);

-- Tabelle für Authentifizierungsprotokolle (z.B. Moodle)Am 29.09.2025 von Eyad bearbeitet
CREATE TABLE auth_protokolle (
    id SERIAL PRIMARY KEY,
    benutzer_id INTEGER REFERENCES benutzer(id) ON DELETE CASCADE,
    externer_user_id VARCHAR(100),
    system VARCHAR(100), -- z.B. "Moodle"
    erstellt_am TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Am 29.09.2025 von Eyad bearbeitet
-- -----------------------------------------------------------
-- Strukur der Datenbank (für ER-Modell, z.B. mit Julia zeichnen):

-- Tabellen:
-- benutzer (id, benutzername, passwort_hash, email, erstellt_am, externer_user_id)
-- rollen (id, rollenname)
-- benutzer_rolle (benutzer_id, rollen_id)
-- raeume (id, raumname, gebaeude, kapazitaet, lageplan, beschreibung)
-- buchungen (id, raum_id, benutzer_id, startzeit, endzeit, status, erstellt_am)
-- eintraege (id, titel, inhalt, benutzer_id, erstellt_am)
-- kommentare (id, eintrag_id, benutzer_id, kommentar, erstellt_am)
-- einstellungen (id, schluessel, wert)
-- bestaetigungsmails (id, benutzer_id, token, erstellt_am, verwendet)
-- auth_protokolle (id, benutzer_id, externer_user_id, system, erstellt_am) <= vllt. bereits umgesetzt, wenn damit die Sessions gemeint sind (David Kuhn)

-- Beziehungen:
-- benutzer_rolle: N:M Beziehung zwischen benutzer und rollen
-- buchungen: N:1 Beziehung zu raeume, N:1 Beziehung zu benutzer
-- eintraege: N:1 Beziehung zu benutzer
-- kommentare: N:1 Beziehung zu eintraege, N:1 Beziehung zu benutzer
-- bestaetigungsmails: N:1 Beziehung zu benutzer
-- auth_protokolle: N:1 Beziehung zu benutzer


-- Kann der Lageplan (Bild/Grundstruktur des Raums) in die Datenbank gespeichert werden? 
-- Ja, das ist in PostgreSQL möglich, z.B. über den Datentyp BYTEA (wie in der Tabelle 'raeume' bereits vorgesehen). 
-- Alternativen: Speicherung des Bildes im Dateisystem und nur der Pfad/URL in der Datenbank (z.B. als VARCHAR). 
-- Vorteil von BYTEA: Alles bleibt in der Datenbank, Backup/Restore ist einfacher. Nachteil: Performance bei großen Dateien.
-- Vorteil Dateisystem: Bessere Performance bei großen Dateien, aber Verwaltung und Backup komplexer.
-- Entscheidung je nach Anwendungsfall und Team-Absprache.

-- 
-- Sollen alle verfügbaren Räume in der Datenbank gespeichert werden? Gibt es eventuell bereits eine Schnittstelle (Campusinfo / offizielle Stundenplan-Seite)?
-- Antwort: Es ist grundsätzlich sinnvoll, alle verfügbaren Räume in der Datenbank zu speichern, um eine vollständige Übersicht und Verwaltung zu ermöglichen. 
-- An der Hochschule Bochum gibt es das Campus-Informationssystem (CIS) sowie offizielle Stundenplan-Seiten, die Informationen zu Räumen und deren Belegung bereitstellen. 
-- Ob eine direkte Schnittstelle (API) zur automatischen Übernahme der Raumdaten existiert, muss mit der IT-Abteilung oder dem Medienservice der Hochschule abgeklärt werden. 
-- Falls keine Schnittstelle vorhanden ist, können die Räume manuell eingepflegt oder ggf. per Datenexport/import übernommen werden. 
-- Eine automatisierte Anbindung wäre jedoch langfristig sinnvoll, um die Daten aktuell zu halten und den Pflegeaufwand zu minimieren.


-- Umsetzung von Berechtigungen: <= teilweise Umgesetzt: Rollen-Check muss in Verbindung zu der aktuellen gültigen Session geprüft werden, ob z.B. jemand Authorisiert ist einen Button zu drücken. 
                                                      -- Dieser Check muss im Backend realisiert werden.

-- Ja, Berechtigungen sollten in der Datenbank gespeichert werden, um eine zentrale und sichere Verwaltung zu gewährleisten.
-- Dies kann z.B. über eine Rollen- und Rechteverwaltung erfolgen (siehe Tabellen "rollen" und "benutzer_rolle").
-- Für die Benutzeroberfläche (Frontend) können die Berechtigungen nach dem Login über das Backend abgefragt werden.
-- Das Backend gibt dann die zugehörigen Rollen und ggf. spezifische Rechte des Benutzers zurück.
-- Im Frontend können daraufhin die sichtbaren und nutzbaren Funktionen dynamisch angepasst werden (z.B. Admin sieht mehr Menüpunkte).
-- Vorschlag: 
-- 1. Rollen und Rechte in der Datenbank verwalten (wie im aktuellen Modell).
-- 2. Nach erfolgreichem Login gibt das Backend die Rollen/Rechte des Users als Teil des Tokens oder als separates Objekt zurück.
-- 3. Das Frontend prüft diese Informationen und blendet Funktionen entsprechend ein oder aus.
-- 4. Zusätzlich sollte das Backend bei jedem API-Aufruf die Berechtigung prüfen, um Manipulationen im Frontend zu verhindern.




