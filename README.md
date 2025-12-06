
# Anleitung STARTEN DES PROJEKTS ab 06.12.2025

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

## Windows (WSL2)

### Voraussetzungen
- **WSL2 mit einer Linux-Distribution** (z. B. Ubuntu) und Zugriff auf das Repository innerhalb dieser Distro.
- **WSL-Zugriff auf den Docker-Daemon**: Docker Desktop öffnen → *Settings → Resources → WSL integration* → gewünschte Distribution aktivieren und optional „Enable integration with my default WSL distro“ einschalten. Anschließend Docker Desktop neu starten lassen und in der WSL-Shell mit `docker ps` prüfen, ob der Zugriff funktioniert.
- **Docker Desktop für Windows** mit aktivierter WSL-Integration für die verwendete Distro. Docker Desktop muss laufen, bevor die Skripte gestartet werden.
- Innerhalb der WSL-Distro dieselben Pakete wie oben: Python 3.13.7, Node.js/npm, curl/tar. Mailpit wird auch hier automatisch nach `tools/mailpit/` entpackt.
- `.env` im Repo muss auf die lokale Datenbank (`postgresql://…@localhost:5433/mydb`) zeigen.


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

