# CampusSpace

CampusSpace ist eine Webanwendung zur Raumreservierung an der Hochschule Bochum. Studierende und Lehrende können freie Räume suchen, Termine buchen und andere Personen einladen. Der Wochenplaner zeigt eigene Buchungen und Einladungen im zeitlichen Zusammenhang.

## Funktionen

- **Räume finden** – Verfügbarkeit für einen Zeitraum prüfen, nach Gebäude und Ausstattung wie Beamer, HDMI oder Hybridtechnik filtern und den Raumkalender öffnen.
- **Buchungen verwalten** – Einzeltermine und je nach Rolle Terminserien anlegen, bearbeiten oder stornieren.
- **Lerngruppen organisieren** – Offenen Gruppen beitreten, Teilnehmende einladen und Einladungen annehmen oder ablehnen.
- **Termine planen** – Im Wochenplaner zwischen Wochen wechseln und Buchungsdetails aufrufen.
- **Konto verwalten** – Registrieren, E-Mail-Adresse bestätigen, anmelden und bei Bedarf das Passwort zurücksetzen.
- **Administration** – Gebäude, Öffnungszeiten, Räume und Benutzerkonten verwalten sowie Buchungsdaten als CSV oder Excel-Datei exportieren.

## Lokal starten unter Windows

Für die Entwicklungsumgebung brauchst du Git, PowerShell, Docker Desktop mit laufender Docker Engine, Node.js mit npm und **Python 3.13.7**. Beim Anlegen von `backend/.venv` prüfen die Startskripte die Python-Version über `python3.13` oder `py -3.13`.

```powershell
git clone https://github.com/SWPCampusIT/SWP.git
cd SWP
```

Führe alle weiteren Befehle im Projektverzeichnis `SWP` aus. Für den ersten Start werden Internetzugriff und etwas Zeit für die Python- und npm-Pakete, das PostgreSQL-Image und Mailpit benötigt.

> [!WARNING]
> Beide Startskripte setzen die lokale PostgreSQL-Datenbank mit `--recreate` neu auf. Beende eine laufende Sitzung vorher mit `safe_stop-dev.ps1` und prüfe, ob der Export erfolgreich war. Sichere wichtige Daten zusätzlich außerhalb des Projektordners.

### Startmodus wählen

Führe **einen** der beiden Befehle aus.

| Ziel | PowerShell-Befehl | Geladene Daten |
| --- | --- | --- |
| Mit dem gespeicherten Stand arbeiten | `.\scripts\safe_start-dev.ps1` | Nach der Einrichtung werden die Tabellen geleert und aus `db_seed_data.sql` befüllt. Beim ersten Start ist das der Stand aus dem Repository. |
| Mit Grunddaten beginnen | `.\scripts\clean_start-dev.ps1` | Schema und Grunddaten aus `db_backup_script.sql` und `db_constants_data.sql`. Der gespeicherte Stand wird übersprungen. |

Die Skripte richten die virtuelle Umgebung ein, installieren die Abhängigkeiten und starten PostgreSQL, Mailpit, FastAPI und Next.js. Mit `--skip-install` kannst du die Paketinstallation überspringen, wenn alle Abhängigkeiten bereits installiert und aktuell sind.

### Start überprüfen

| Dienst | Lokale Adresse | Prüfung |
| --- | --- | --- |
| CampusSpace | [localhost:3000](http://localhost:3000) | Die Startseite öffnet sich. |
| FastAPI | [localhost:8000/health](http://localhost:8000/health) | Die API antwortet mit `{"status":"ok"}`. |
| API-Dokumentation | [localhost:8000/docs](http://localhost:8000/docs) | Swagger UI zeigt die verfügbaren Endpunkte. |
| Mailpit | [localhost:8025](http://localhost:8025) | Hier landen lokale Testmails. Der SMTP-Port ist `1025`. |
| PostgreSQL 15 | `localhost:5433` | Für pgAdmin die Datenbank `mydb` und die lokalen Zugangsdaten verwenden. |

### Erste Buchung testen

1. Öffne [Registrieren](http://localhost:3000/register) und verwende für den lokalen Test eine studentische Adresse wie `testperson@stud.hs-bochum.de`.
2. Öffne die Bestätigungsmail in [Mailpit](http://localhost:8025) und folge dem Link. Die E-Mail-Bestätigung ist in der mitgelieferten Konfiguration aktiviert.
3. Melde dich an und wähle unter [Räume finden](http://localhost:3000/rooms) einen freien Zeitraum innerhalb der Gebäudeöffnungszeiten.
4. Buche einen Raum und prüfe den Termin unter [Meine Buchungen](http://localhost:3000/bookings) und im [Wochenplaner](http://localhost:3000/planner). Wähle dort die Woche des gebuchten Termins aus.

### Sitzung beenden

| Ziel | PowerShell-Befehl | Auswirkung |
| --- | --- | --- |
| Änderungen speichern | `.\scripts\safe_stop-dev.ps1` | Exportiert die Daten nach `backend/SQL/db_seed_data.sql` und stoppt den Datenbankcontainer. |
| Ohne Export beenden | `.\scripts\kill-dev.ps1` | Entfernt den Datenbankcontainer zwangsweise. Die bisherige SQL-Datei bleibt unverändert. |

Melde dich vor dem Export ab. Prüfe im Terminal, ob `Seed-Dump aktualisiert.` erscheint. Beim nächsten Start mit `safe_start-dev.ps1` wird der exportierte Stand geladen.

> [!IMPORTANT]
> Auch nach einem Start mit `clean_start-dev.ps1` überschreibt ein erfolgreicher Export den bisherigen Stand. Die Datei `db_seed_data.sql` steht unter Versionskontrolle. Prüfe vor einem Commit mit `git status`, ob sie geändert wurde. Halte lokale Konten, Sitzungsdaten und persönliche Daten aus dem Commit heraus.

### Linux und WSL

Die [Bash-Skripte](scripts/linux_scripts/) liegen eine Verzeichnisebene tiefer als die PowerShell-Skripte. Start, Stopp und Datenbank-Setup bestimmen `REPO_ROOT` über `$SCRIPT_ROOT/..` und landen dadurch in `scripts/`. Dort fehlen `backend/` und `frontend/`. Für das aktuelle Layout müsste der Pfad in diesen Skripten über `$SCRIPT_ROOT/../..` aufgelöst werden. Die oben beschriebenen Startmodi gelten für Windows.

## Rollen und Buchungsregeln

| Rolle | Rechte und Grenzen in der Standardkonfiguration |
| --- | --- |
| `student` | Bis zu drei aktive Buchungen mit jeweils höchstens vier Stunden. Einzeltermine und interne Einladungen. |
| `faculty` und `prof` | Zusätzlich Serienbuchungen, Lehrveranstaltungen und externe Einladungen. Die studentischen Zeit- und Anzahlgrenzen entfallen. |
| `admin` | Zusätzlich Zugriff auf alle Buchungen, Datenexport und Verwaltungsfunktionen. |

Die [Buchungsregeln](backend/app/bookings/policy.py) verwenden bei mehreren Rollen die Rolle mit der höchsten Priorität. Die [Standardwerte](backend/app/constants.py) lassen sich über `backend/.env` anpassen.

| Variable | Wert | Bedeutung |
| --- | --- | --- |
| `STUDENT_MAX_DURATION_HOURS` | `4` | Dauer einer studentischen Buchung in Stunden |
| `STUDENT_MAX_ACTIVE_BOOKINGS` | `3` | Gleichzeitiges Kontingent aktiver Buchungen pro Studierendem |
| `MAX_RECURRENCE_MONTHS` | `6` | Maximaler Zeitraum einer Terminserie in Monaten |
| `BOOKING_TIMEZONE` | `Europe/Berlin` | Zeitzone für die Buchungslogik |
| `EMAIL_CONFIRMATION_REQUIRED` | `true` | E-Mail-Adresse bei der Registrierung bestätigen |

## Aufbau des Projekts

Das Frontend verwendet Next.js 15, React 19, TypeScript und Tailwind CSS. Die [API-Routen von Next.js](frontend/app/api/) leiten Anfragen an das Python-Backend weiter. FastAPI verarbeitet die Anfragen und greift über SQLAlchemy und psycopg2 auf PostgreSQL zu.

| Pfad | Inhalt |
| --- | --- |
| [frontend/app/](frontend/app/) | Seiten für Raumsuche, Buchungen, Planer, Lerngruppen und Kontoverwaltung |
| [frontend/components/](frontend/components/) | Gemeinsame UI-Komponenten, Buchungsformular und Wochenplaner |
| [backend/app/main.py](backend/app/main.py) | FastAPI-Einstiegspunkt mit `/auth`, `/rooms`, `/bookings`, `/stats` und `/health` |
| [backend/app/bookings/](backend/app/bookings/) | Buchungslogik, Validierung, Berechtigungen und Benachrichtigungen |
| [backend/db/](backend/db/) | Datenbankmodelle und Verbindungsverwaltung |
| [backend/SQL/](backend/SQL/) | Datenbankschema, Grunddaten und gespeicherter Datenstand |
| [scripts/](scripts/) | Start, Datenbankeinrichtung und Beenden der Entwicklungsumgebung |

Die Abhängigkeiten stehen in [frontend/package.json](frontend/package.json) und [backend/requirements.txt](backend/requirements.txt). Die Skripte starten die Anwendung im Entwicklungsmodus mit `npm run dev` und Uvicorn mit `--reload`.
