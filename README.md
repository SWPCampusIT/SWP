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


