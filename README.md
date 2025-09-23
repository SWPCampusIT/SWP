## VORWORT 

<ins>**ALLGEMEIN WICHTIG:**</ins>
Es gibt einige Probleme/Aufgaben, wie das Projekt aufgebaut und was genau genutzt wird, um die ganzen Schnittstellen miteinandern zu verbinden! 

- Vllt. wird in Zukunft ein Bash-Skript verwendet die Frontend und Backend gleichzeitig startet
- Die Möglichkeit das Frontend separat mit npm hochzufahren gilt weiterhin!
- Problem: Aufbau des Projekts muss genauer beschrieben werden 
- Backend muss ggf. noch angepasst werden
  - im Moment wird Unicorn genutzt, mit einem .venv (Virtual Environment) Python-Version: 3.13.7, die irgendwie eine Verbindung zum Front-/Backend und der Datenbank hat. 
    -  wie genau diese Verbindung funktioniert (der Aufbau) ist in Bearbeitung siehe ***SWP-Funktionalitäten.md***

Alle aktuellen Aufgaben werden in ***SWP-Funktionalitäten.md*** hier in diesem Repo zu finden sein.

# Starten

**Frontend** wird mit npm (Node Paket Manager) gestartet. 

**Backend** wird mit einer bestimmten .venv (virtual environment) mit Python gestartet. 
Hier müssen bestimmte Pakete installiet werden, die in Kombination mit Unicorn (anscheinend eine Schnittstelle) gestartet wrid <= @Omar ist hier der Ansprechpartner

Ob und wie Unicorn genutzt wird und wie die ganzen Schnittstellen funktionieren, wird noch geklärt.
Aufgabe dazu ist in GitHub unter ***SWP-Funktionalitäten.md*** zu finden

### Frontend-Start

In Ordner **/frontend** navigieren und CMD öffnen

## Developer start

- Änderungen werden automatisch auf der Seite aktualisiert
- Webseite ist deutlich langsamer

```
npm install
npm run dev
```

Im Browser: http://localhost:3000 aufrufen

## Produktionsversion

- für den Endnutzer gedacht
- schnell und stabil
- Änderungen werden erst bei einem Neustart angezeigt

```
npm run build
npm start

```

### Hinweis

Falls es Versionskonflikte gibt am Ende den Befehl:
```
npm install --legacy-peer-deps
```
ausführen.

Hier ist aber noch ein Problem, es müsste eigentlich ohne starten Aufgabe dazu in ***SWP-Funktionalitäten.md*** zu finden.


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

Wird in Python geschrieben. Im Moment haben wir "nur" einen Entwurf und eine "provisorische" Verbindung zur Datenbank, Frontend, Backend

# Versionen

## Frontend
 Im Frontend werden die Dependencies automatisch im package.json + package-lock.json festgelegt
 und automatisch mit npm install, installiert


## Backend

Dependencies können in einer package.json geschrieben werden

Python: 3.13.7 <= wird genutzt


### Hinweis:
.tsx = TypeScript mit React-Komponenten(JSX + Typen?)
.ts = reine TypeScript-Datei (nur Logik)

- Falls .env Dateien z.B. für die Datenbank genutzt werden, darf nicht in github hochgeladen werden
  - in gitIgnore packen


### Berechtiugngen (eventuell erstmal nicht soo relevant)

- bestimmte Berechtigungen für die Datenbank umsetzen (falls nötig), damit man nicht nur einen User hat der alles darf

Bespiel: (ist NOCH NICHT WICHTIG!!!)
-- Haupt-Admin (aus .env oder Standarduser)
-- wird durch POSTGRES_USER und POSTGRES_PASSWORD automatisch erstellt

-- Nur lesender Benutzer
CREATE USER readonly_user WITH PASSWORD 'readonly123';
GRANT CONNECT ON DATABASE projekt_db TO readonly_user;
GRANT USAGE ON SCHEMA public TO readonly_user;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO readonly_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO readonly_user;

-- App-Benutzer (lesen/schreiben)
CREATE USER app_user WITH PASSWORD 'app123';
GRANT CONNECT ON DATABASE projekt_db TO app_user;
GRANT USAGE, SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_user;

