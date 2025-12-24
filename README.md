
# Anleitung STARTEN DES PROJEKTS ab 06.12.2025

# Hinweis zum beenden des Projekts:
- Das "normale" stopp-script, speichert den aktuellen Stand der DB und beendet die Fenster damit beim nächsten Starten die gespeicherte db_seed.sql wieder eingelesen werden kann

- Das kill-dev script, beendet ohne speichern der DB = alle vorgenommenen Änderung in der DB werden nicht gespeichert => z.B. es wird ein neuer User angelegt und das Projekt über kill-dev script beendet. USER != gespeichert

***Hinweis:***
Achtet darauf das ihr euch abmeldet wenn ihr das Script beendet, da der User womit wir auf der db zugreifen keine Rechte hat, selber Sessions einzufügen, wodurch das Script abbricht. 

## Windows

- PowerShell im Projektverzeichnis öffnen
- Docker Desktop starten und warten, bis der Daemon läuft, sonst können die Skripte keinen Container anlegen.
- `.\scripts\start-dev.ps1` ausführen 

- Zum Beenden `.\scripts\stop-dev.ps1` verwenden. Dadurch werden Backend-/Frontend-Terminals geschlossen, der Docker-Container gestoppt und – wichtig – der aktuelle Datenbankstand in `backend/SQL/db_seed_data.sql` geschrieben. Nur so bleibt dein lokales Seed-File aktuell.
- Falls in der DB ***NICHTS*** gespeichert werden soll, einfach `.\scripts\kill-dev.ps1` ausführen.

## Datenbank

- **pgAdmin-Verbindung** (nach `start-dev.sh` oder `start-dev.ps1`):
  1. Add new Server.
  2. Host: `localhost`
  3. Port: `5433` (wird vom Script auf den Container weitergeleitet)
  4. Maintenance DB / Database: `mydb`
  5. Username: `postgres`
  6. Passwort: `postgres` (oder eigene Werte, falls du die Umgebungsvariablen geändert hast)
- Nach jedem `stop-dev` findest du den aktuellen Seed-Dump unter `backend/SQL/db_seed_data.sql`
- **Browser-DB-View**: Beim Start wird automatisch ein leichtgewichtiger Viewer (pgweb) auf `http://localhost:8081` gestartet, der direkt die lokale DB anzeigt. Deaktivieren per `DB_VIEWER_ENABLED=false` (optional Ports/Name via `DB_VIEWER_PORT`, `DB_VIEWER_CONTAINER`, `DB_VIEWER_IMAGE`).

## Linux (native)

### Voraussetzungen
- **Python 3.13.7** (zwigend via `altinstall` = Befehl zum ausführen muss python3.13 lauten! + mit python3.13 --version => 3.13.7, überprüfen!). Das Skript legt automatisch `backend/.venv` an.
- **Node.js inkl. npm** (LTS-Version genügt). `npm install` läuft automatisch im Frontend.
- **Docker** inkl. laufendem Daemon. Standardmäßig wird der Benutzer in der Gruppe `docker` erwartet (`sudo usermod -aG docker <user>` und danach `newgrp docker` ausführen).
- **curl + tar** (werden von `start-dev.sh` genutzt, um Mailpit herunterzuladen). Mailpit selbst wird automatisch nach `tools/mailpit/` installiert.
- **Zugriff auf das Repository** inklusive `backend/.env` mit einer lokalen `DATABASE_URL`.

### Start / Stop
1. Repository klonen/öffnen und ins Projektverzeichnis wechseln.
2. `./scripts/start-dev.sh` ausführen. Das Skript
   - erstellt/aktualisiert die virtuelle Python-Umgebung,
   - führt `pip install` und `npm install` (falls nötig) aus,
   - startet Docker-Postgres, Mailpit, Backend & Frontend in separaten Terminals.
3. Wenn man beenden möchte: `./scripts/stop-dev.sh`. Dadurch werden
   - alle Prozesse beendet und Terminalfenster geschlossen,
   - der aktuelle Datenbankstand nach `backend/SQL/db_seed_data.sql` exportiert,
   - der Postgres-Container sauber gestoppt.



### Start / Stop
1. Docker Desktop starten und sicherstellen, dass die WSL-Integration für die gewünschte Distro aktiviert ist.
2. WSL-Terminal öffnen, ins Projektverzeichnis wechseln.
3. `./scripts/start-dev.sh` innerhalb von WSL ausführen (gleiches Verhalten wie unter Linux).
4. Zum Beenden `./scripts/stop-dev.sh` in WSL ausführen – damit werden die Prozesse beendet, der Seed-Dump aktualisiert und der Docker-Container gestoppt.


### Noch nicht umgesetzt
> Hinweis: Die PowerShell-Skripte (`scripts/start-dev.ps1`, `scripts/setup-local-db.ps1`) können weiterhin genutzt werden, sind jedoch funktional identisch zu den Bash-Versionen. Unter Windows empfehlen wir den WSL-Weg, damit keine Unterschiede zwischen den Umgebungen entstehen.


# Aufbau des Projekts:

# Aufgaben:

Alle aktuellen Aufgaben werden in ***SWP-Funktionalitäten.md*** hier in diesem Repo zu finden sein.

# Starten

__SWP/scripts/start-dev.ps1__ => Anleitung Befolgen und ausführen   ==   Backend&Frontend wird automatisch gestartet. Bei vielen Fehlern erscheint ein Hinweis-Text.

- Im Moment nur der Developer start, falls das Projekt produktiv deployed wird, muss das Script angepasst werden:
  - z.B.: npm run dev **austauschen mit** npm run build & npm start, etc. 





# Was ist npm?
Node Package Manager 

- Installiert automatisch genutzte Pakete/Bibliotheken (z.B. React, Next.js)

Es ist anscheinend eine Laufzeitumgebung, wo unser "Projekt" läuft
genauere Erklärung folgt noch...

# Aufbau Projekt

## Frontend:
- Next.js => Framework für React
- React   => JavaScript-Bibliothek. Next.js nutzt React

- React Hook => Hilfsfunktionen in React z.B. merkt sich mit der "Funktion": useState, ob ein User eingeloggt ist
- Rechart => Externe/ zusätzliche React-Bibliothek für Balken und Diagramme

- Tailwind CSS => nicht relevant mehr Design von Buttons

- TypeScript (ist wie JavaScript) <= wird von Next.js genutzt


## Detailierte Erklärung

Next.js & React 

- React = Bibliothek mit der man UI-Komponenten baut (Buttons, Formulare, Tabellen etc..)
      - bietet Funktionen wie useState (ist User noch eingeloggt?)
      - Buttons werden automatisch geändert und hat immer dieselbe definierte Funktion bei einem Klick

- Tailwind CSS ist für das Design des Buttons zuständig

- Recharts = ein zusätzliche externe Bibliothek, die mit React gut zusammenarbeiten kann (Balken und Diagramme) => NUTZT React, um Balken und Diagramme zeichnen zu lassen?

- Next.js = Framework, das auf React aufsetzt
    - Routing(/login und /register enstehen automatisch aus den Ordnern app/)
    - API routen etc.
    - nutzt den button, um z.B. in einer Funktion zu sagen, was als nächstes geladen werden soll, z.B. wenn man auf Login klickt, soll die Startseite geladen werden
    
React   = Motor
Next.js = Auto drumherum

## Backend

Python (FastAPI): Im moment nur main.py, muss noch in models, classes etc. aufgeteilt werden

# Versionen

Script zum starten gibt hierzu automatisch Hinweise wenn im Backend oder Fronted was fehlt.

## Frontend
- Im Frontend werden die Dependencies automatisch im package.json + package-lock.json festgelegt und automatisch mit npm install, installiert


## Backend
- Python: 3.13.7


### Hinweis:
.tsx = TypeScript mit React-Komponenten(JSX + Typen?)
.ts = reine TypeScript-Datei (nur Logik)
