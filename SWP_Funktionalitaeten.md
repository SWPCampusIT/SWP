# Vorwort:
- Überlegungen müssen vorher mit dem Team abgesprochen werden, NICHT direkt umsetzen.

überall wo meistens Überlegungen, Vorschläge oder sonstiges steht, sollte mit dem Team abgeklärt werden/Ideen vorgestellt werden!

# Aufgabenverteilung:

## => OMAR, DAVID

- Aufgabenverteilung auch über GitHub möglich => vllt. umsetzen, wenn das Projekt fortgeschrittener ist 

- Nodes (laufzeiten) erklären
- env.local und .env sind nicht richtig implementiert (muss geprüft werden)!
- Zusätzliches Problem beim pushen und pullen vom repo, es werden immer sehr viele Dateien geändert, vllt. muss .gitignore noch angepasst werden!
- Aufbau und Struktur des Projektes analysieren (Frontend)
- Frontend (npm install --legacy-peer-deps) Fehler rausfinden, DARF NICHT VORKOMMEN!

- Backend Aufbau bestimmen und die Schnittstellen zwischen Frontend, Backend (FAST-API, Unicorn), Datenbank analysieren 
    - get/Post Methoden bestimmen und den Zusammenhang verstehen
    - Unicorn? 
        - Eine Laufzeitumgebung der das Python-Programm für das Backend im Hintergrund laufen lässt?
        - kann das auch auf einen Server deployed werden?
        - Wofür .venv (Virtual Environment)? Geht das auch ohne?
        - Wie kann sichergestellt werden, dass die richtige Python-Version im .venv genutzt wird?
        
    - Aktuelle Backend Implementation ggf. vereinfachen!
    - Versionssicherstellung Backend ( Beim Frontend wird das durch React automatisch gemacht)

- Falls keine einfache Implementations-Möglichkeit, Bash Script erstellen, um Front-/Backend gleichzeitig zu starten

- Nachdem der Aufbau und die Struktur verstanden, dokumentiert und den anderen Mitglieder vorgestellt wurde:
    - Login-/Registrierung
        - Cookies-Sessions implementieren? 
        - Bei Login und Registrierung muss überprüft werden, ob eine Session noch gültig ist. Ob das über ein Session-Cookie oder vom Backend aus mit GET/auth/me gemacht wird, muss noch geklärt werden



## Fehler die bei der Bearbeitung aufgekommen sind:
- auf der hauptpage unter: app/page.tsx werden nicht die methoden genutzt die in lib/api.ts definiert wurden. Redundanz: überlegen, ob man das nutzt oder die Methoden direkt auf der Seite definiert
- api routen müssen umgesetzt werden, aktuell kommuniziert das frontend direkt mit dem backend
- falsche bcrypt version, musste in requirements.txt und damit im .venv ergänzt werden, da es sonst nicht funktioniert hatte

-------------------------------------------------------------------------

## => EYAD, MO

**Frontend**:
- Frontend Ergänzungen sind okay und dürfen gepushed werden
    - Das was **Omar** im Frontend gesetzt hat, darf nicht verändert werden!

- Überlegung ob ein Stundenplan angezeigt wird als ÜBERSICHT, um Beispielsweise Vorlesungen des jeweiligen Semesters / Fachbereichs anzuschauen. Hier könnten alle Buchungen und Vorlesungen/Übungen angezeigt werden.

Aufgabe Datenbank Entwurf:
***ACHTUNG*** die Datenbank darf im Moment NICHT verändert werden!

**Datenbank-Entwurf**:
- Strukur der Datenbank bestimmen (ggf. mit Julia --> ER-Modell) **(Erledigt, muss aber mit Julia weiter gemacht werden, Julia funktionier bei mir am PC nicht!!!!!!!)**
    - User-Tabelle und Hochschul-Mails <-- ACHTUNG auf Hinweise Anja Tenberger achten siehe unten **(Erledigt)**
        - ggf. wird das mit einem Authentifizierungsprotokoll (Moodle) gemacht und es müssten nur User-ID's gespeichert werden **(Erledigt)**
    - Beziehung zu Buchungen etc. **(Erledigt)**
    - weitere Tabellen? Welche sind nötig? **(Erledigt)**
    - Kann der Lageplan (Bild/Grundstrukur des Raums) in die Datenbank gespeichert? Macht das Sinn und ist in Postgres möglich? Welche Möglichkeiten haben wir? **(Erledigt)**
    - Alle Verfügbaren Räume in der Datenbank speichern? Gibt es eventuell bereits eine Schnittstelle (Campusinfo / offiziele Stundenplan-Seite)? **(Erledigt)**
    - Umsetzung von Berechtigungen. Sollte das in der Datenbank gespeichert werden? Wie könnten diese Berechtigungen auch für die Benutzerobefläche (Frontend) umgesetzt werden. Vorschläge dazu... **(Erledigt)**

-------------------------------------------------------------------------
# Nächste Aufgaben 1:
__Noch nicht alle Aufgaben zusammengefasst und müssen verteilt werden__

- Besprechung: Backend-Logik von Login/Registrierung 
- Backend-Aufgaben verteilen
- Backend main.py aufteilen / trennen in: models.py, database.py, etc.
- .env Dateien erstellen für DATABASE-URL etc.

- Login/Registrierung-Ergänzungen:
    - Keine Validierung für korrekte Mail-Adressen der Profs.: Eventuell ein WebScrapper der eine DB mit aktuellen Daten befüllt für den Abgleich, damit kein Student sich als Prof. ausgeben kann: https://www.hochschule-bochum.de/fbe/team/alle-personen/#a
      => ACHTUNG: ggf. ist das nicht nötig, wenn die Mail sowieso bestätigt werden muss!!!

    - Mehrfache Session Cookies: Es können mehrfache Session-Cookies erstellt werden, indem sich auf die Seite mit zurück gehen erneut angemeldet wird <=> Konsequenzen noch unklar und muss gefixxt werden
    - Bestätigungsmails umsetzen, für eine erfolgreiche Registrierung
    - Passwort vergessen umsetzen
    - Admin Vergabe umsetzen
    - Bei mehrfachen Falscheingaben (Passwort): Anmeldung blockieren und Authentifizierungsmail schicken zum bestätigen.
    - Mindestlänge beim registrieren umsetzen

    - noch keine API-Schnittstelle zu moodle (darum später kümmern, keine Priorität)

- Frontend Ergänzungen:
    - Wenn man sich anmeldet muss auf der Hauptpage die beiden Buttons für Anmeldung und Registrieren, die sich mitten auf der Seite befinden entfernt werden!

-------------------------------------------------------------------------
# Nächste Aufgaben 2

## Startseite im Frontend Anpassungen:
- Leiste: 500+ Räume, 1.2 k Nutzer ... mit einer DB-Logik hinterlegen!
- Abschnitt: "Für wen ist CampusSpace" vllt. komplett entferenen auch hinterlegte Links
- Bewertungen von Nutzer entfernen, falls keine Profile dafür angelegt werden können oder es zu kompliziert ist oder diese Funktion nicht umgesetzt wird.
- Letzter Abschnitt in blau ggf. komplett entfernen oder anpssen, dass nur => Räume entdecken angezeigt wird
- Funktion hinzufügen, falls man angemeldet ist, dass man sich nicht erneut registrieren kann: Hinweis: Bitte melden Sie sich ab, bevor Sie sich neu registrieren (sowas in der Art) => **@Eyad**

Räume finden:
- Lerngruppen aktiv entfernen


## Räume finden
DB-Tabelle:
- Gebäude, Räume (Austattung, Kapazität, etc.), Zeitslots, Raumstatus => gucken wie das angelegt werden kann
- Beziehung zu anderen Tabellen (auch noch nicht vorhandenen überlegen) wie z.B. Meine Buchungen oder Lerngruppen

- **Vorgabe AT**: Alle Verfügbaren Räume in der Datenbank speichern => ggf. CampusInformationsSystem als Quelle
    - Anmerkung: Falls ein paar Räume fehlen ist das erstmal nicht schlimm!
    - Möglichkeit den Medienservice (im Internet googlen) der Hochschule Bochum bereits dafür eine Datenbank hat für die Räume und IT-Infrastruktur könnnten da mal nachfragen, dass wir das benötigen würden im Rahmen unseren Projektes

## Anbindung an das Frontend/Backend
- Überlegungen: Wo Frontend/Backend Funktionalitäten?
- Filtermöglichkeiten

2.	Raumübersicht & Filterung
•	Übersicht über alle Räume inklusive Belegung, Ausstattung und Standort
•	Filtermöglichkeit nach Zeitraum, Kapazität, Ausstattung und Gebäude

3.	Raumdetails & Buchungen
•	Detailansicht zur Ausstattung, Lageplan, Buchungsmöglichkeit
•	Prüfung auf Buchungskonflikte (z.B. Kollisionen bei Doppelbuchungen)

- Gebäudeplan


- **Vorgabe AT**: Vorschläge für die Lösung wie sichergestellt werden kann, dass Räume wirklich frei sind und die Planung der Raumbelegung von Professoren-/innen abgeschlossen ist und wie wir es in unserem System berückichtigen können

- Zusätzlich aufpassen, dass bestimmte Icons ggf. entfernt werden, wenn die Funktionalität nicht umgesetzt

- Überlegungen wie Details angepasst werden können, falls ein Raum der z.B. vorher keinen Beamer hatte, nun einen hat. => Admin's können dies verwalten? 

-------------------------------------------------------------------------
# Backlog (Aufgaben die erst später angegangen werden können)

 - Rechte:
    - "Rechte-Vergabe" bereits umgesetzt, wie das auf der Seite implementiert werden kann, dass ein Prof. mehr kann als ein Student, ist noch unklar und muss geprüft werden

    - Überlegung: Für einen Prof. bspw. einen zusätzlichen versteckten Button mit einer bestimmten Funktion (alle Studenten aus einem gebuchten Raum rausschmeißen). Diese muss mittels der Überprüfung der aktuellen gültigen Session (ist Benutzer angemeldet) und der geforderten Authorisierung (ist Benutzter (Prof.)) umgesetzt werden. Dieser Check wird mittels eigener API-Route und zusätzlichen Endpoints (@app.post("...")) im Backend/main.py geprüft.

- Admin Vergabe umsetzen
    
- auf der hauptpage unter: app/page.tsx werden nicht die methoden genutzt die in lib/api.ts definiert wurden. Redundanz, muss sowieso entfernt werden, da es nur eine Abhängigkeit zu dem Backend-Test (Omar): "ITEMS" ist.

- DB in Abstimmung erweitern:
    - ACHTUNG: akutelle Tabellen nur mit Vorsicht erweitern, da diese dann auch für das Model in Backend/main.py angepasst werden müssen

    - Grundsstruktur für Login/Registrierung wurde angelegt, muss aber mit z.B. der Tabelle: "Räume" erweitert werden, vgl.: __Backend/SQL/TEST_DATENBANK_TABLE.sql__

    - Abstimmen welche Tabellen/Spalten in der DB ergänzt werden müssen, da bereits einige angelegt sind.

    - Abstimmen wie der Lageplan (Bilder) in der DB abgespeichet werden sollen
        - Vorschlag: vllt. nur PFAD, um die Performance der DB nicht zu beeinträchtigen vgl.: __Backend/SQL/TEST_DATENBANK_TABLE.sql__

    - Abstimmen wie die Räume in der DB gespeichert werden können
 
- Buchungen sollten nur funktionieren, wenn man angemeldet ist!

- db backupScript irgendwann ausprobieren => ACHTUNG: Riskant, da das Script fehlerhaft sein könnte, mit vorsicht und abstimmung mit den anderen ausprobieren (vllt. sogar zusammen machen)

- Backup pgAdmin korrekt erstellen

- Frontend Ergänzungen:
    - "Dummy-Daten" schrittweise entfernen 

- Kommentare ergänzen / anpassen
    - ä oder ae, einheitlich ändern

- Icon hinzufügen (frontend) sowas wie z.B. bei firefox neuer Tab (oben die icons)

- Nächste Schritte: Räume und Buchung

        Der nächste Entwicklungsfokus liegt auf den Bereichen Räume finden, Buchungen und Lerngruppen.
        
        Die Teamarbeit konzentriert sich auf die Datenbanklogik und die Verknüpfung der relevanten Tabellen.
        Geplant ist eine Raumübersicht, in der Belegungen und freie Zeiten pro Raum sichtbar sind.
        
        Zur besseren Darstellung soll ein Zeitplan pro Raum zeigen, wer den Raum wann gebucht hat.
        Die Integration von Stundenplänen ist geplant – zunächst nur für den Fachbereich Informatik. Die Anzeige soll               zwischen offiziellen Vorlesungen (z. B. durch Professoren) und studentischen Buchungen unterscheiden.
- 

**Rollen**:
**Vorgabe AT**: Anforderungen Benutzeroberfläche:

    Admins:
    - Räume sollten neu anlegbar sein!
    - Information über die Räume müssen bearbeitbar sein
    - können alle gebuchten Räume sehen und filtern!

- Stundenplan in meine Buchungen umsetzen (glaube sollten/müssen das machen) siehe Aufgabenbeschreibung

- **Vorgabe AT**: Vorschläge für die Lösung wie sichergestellt werden kann, dass Räume wirklich frei sind und die Planung der Raumbelegung von Professoren-/innen abgeschlossen ist und wie wir es in unserem System berückichtigen können

- pycache in gitignore korrekt hinzufügen

    !!!AUFGABE DOPPELT bereits in Nächste Aufgaben 2!!!
- Neue Aufgabe: Dynamische Statistik-Anzeige auf der Startseite
    Ziel:
    Die bisher statisch angezeigten Zahlen („500+ Räume“, „1.2k Nutzer“, „98 % Zufriedenheit“, „24/7“) sollen automatisch aus der Datenbank geladen werden.

-------------------------------------------------------------------------
# Herausforderungen

- Schnittstellen und Raumdaten:

        Eine zentrale Herausforderung ist der Zugriff auf reale Raumdaten oder eine geeignete Schnittstelle.
        Mögliche Ansprechpartner sind Herr Koch (ehemals Campus Info) sowie die Campus IT oder das Medienzentrum.
        
        Das neue Hochschulsystem HISinOne soll langfristig Raumplanung und Buchungen zentral abwickeln.
        Eine direkte Schnittstelle zu HISinOne wäre ideal, ist aber voraussichtlich kurzfristig nicht realisierbar, da das          System noch im Aufbau ist und keine externen Schnittstellen für Studienprojekte bereitgestellt werden.
        
        Übergangsweise wird mit Dummy-Daten gearbeitet: Das Team legt fiktive Räume und manuelle Stundenpläne an, um die            Buchungslogik unabhängig zu entwickeln und zu testen.

-------------------------------------------------------------------------

# Anja Tenberger 1. Termin 

In diesem Termin hatte unsere Projektbegleiterin weitere Vorschläge genannt, die wir in unserer Seite am besten zusätzlich implementieren könnten/sollen.

- Bestätigungsmail umsetzen für Login/Registrierung
- Authentifizierungsprotokoll wie z.B. in Moodle  => Externe fragen, ob dieses Protokol/API von unserer Seite irgendwie genutzt / implementiert werden kann. Dieses Protokoll bestätigt sozusagen, einen Student der Hochschule Bochum!
- Alle Verfügbaren Räume in der Datenbank speichern => ggf. CampusInformationsSystem als Quelle
    - Anmerkung: Falls ein paar Räume fehlen ist das erstmal nicht schlimm!

- Möglichkeit den Medienservice (im Internet googlen) der Hochschule Bochum bereits dafür eine Datenbank hat für die Räume und IT-Infrastruktur könnnten da mal nachfragen, dass wir das benötigen würden im Rahmen unseren Projektes

Anforderungen Benutzeroberfläche:

    Admins:
    - Räume sollten neu anlegbar sein!
    - Information über die Räume müssen bearbeitbar sein
    - können alle gebuchten Räume sehen und filtern!


- Es müssen Rollen umgesetz werden: Verwaltung, Admins, Studenten, Professoren-/innen

- Stundenplan in meine Buchungen umsetzen (glaube sollten/müssen das machen) siehe Aufgabenbeschreibung **=> EYAD, MO**

- Vorschläge für die Lösung wie sichergestellt werden kann, dass Räume wirklich frei sind und die Planung der Raumbelegung von Professoren-/innen abgeschlossen ist und wie wir es in unserem System berückichtigen können

# Anja Tenberger 2. Termin (Termin 27 Oktober) 

Projektmanagement, Abgabe und Präsentation

Eine Mini-Dokumentation (8–10 Seiten) ist für die Abgabe vorgesehen.
Sie soll enthalten:

- Zielsetzung und Projektverlauf

- Erreichte und nicht erreichte Ziele (mit Begründung)

- Aufgetretene Probleme und Lösungsansätze

- Geplante Folgeschritte

Ein detaillierter Codebericht ist nicht erforderlich.
Die Teamarbeit ist in Sprints organisiert, wodurch die Dokumentation gut strukturiert werden kann.

Die Abschlusspräsentation kann als Live-Demo oder als Videoaufzeichnung erfolgen.
Die Abgabe ist für Ende Februar vorgesehen – zwischen erster und zweiter Klausurenphase.
Bei Bedarf besteht zeitliche Flexibilität.

Die Bewertung erfolgt anhand der Dokumentation und einer Funktionsprüfung (Login, Buchungen). Eine tiefgehende technische Prüfung erfolgt nur bei unvollständigen oder fehlerhaften Ergebnissen.

**Nächster Termin letzte November- oder erste Dezemberwoche**

**WICHTIG HINWEIS**
ggf. sollten wir zwischendurch aufschreiben was wir bis dahin gemacht haben oder dieses Protokoll der Aufgabenverteilung behalten, um zu zeigen das wir dabei sind!!!

Dazu muss am Ende ein Tätigkeitsbericht geschrieben werden. Deshalb ist das wichtig, immer zu dokumentieren, was wir gemacht haben! 

Wie diese Dokumentation stattfindet und ob weiter github und .md Dateien genutzt werden, muss abgeklärt werden, vllt. über ein neues Tool und das hier wird mit copy-/past übernommen


------------------------------------------------------------------------------------------------


# Allgemein Anforderungen!


# Funktionale Anforderungen
1.	Benutzerregistrierung und -anmeldung                                        ✅
•	Registrierung über die Hochschul-Mailadresse
•	Anmeldung mit E-Mail und Passwort  

2.	Raumübersicht & Filterung
•	Übersicht über alle Räume inklusive Belegung, Ausstattung und Standort
•	Filtermöglichkeit nach Zeitraum, Kapazität, Ausstattung und Gebäude

3.	Raumdetails & Buchungen
•	Detailansicht zur Ausstattung, Lageplan, Buchungsmöglichkeit
•	Prüfung auf Buchungskonflikte (z.B. Kollisionen bei Doppelbuchungen)

4.	Buchungsübersicht & Verwaltung
•	Persönliches Dashboard zur Verwaltung eigener Buchungen
•	Möglichkeit zur Bearbeitung oder Stornierung von Buchungen
 
5.	Visuelle Buchung
•	Buchung über Gebäude-/Etagenplan mit grafischer Darstellung
•	Navigation über Kombobox (Gebäude, Etage, Zeitraum)
•	Farbliche Markierung (grün = buchbar, rot = belegt)

6.	Admin-Funktionalitäten
•	Administratoren (z. B. Verwaltung) können Räume anlegen, bearbeiten, löschen
•	Verwaltung aller Buchungen möglich

7.	Export von Buchungsdaten
•	Export von Raumbelegungen im CSV- oder Excel-Format (nur für Admins)

8.	Benachrichtigung per Mail
•	Automatische E-Mail-Benachrichtigungen bei Buchungen, Änderungen oder Erinnerungen 


# Ergänzungen:
•	Eine mögliche Integration mit dem Kalender der Hochschule wird angestrebt.
•	Passwortvorgaben (z. B. Mindestlänge, Sonderzeichen) sollen sicherstellen, dass Konten geschützt sind.
•	Datenschutzvorgaben (DSGVO) werden beachtet.

## Website:
-	Dashboard: Persönliche Übersichtsseite für eigene Buchungen

-	Etagenplan: Interaktive Darstellung eines Gebäudegrundrisses mit Rauminformationen

-	Raumübersicht: Darstellung aller Räume und deren Verfügbarkeit in Echtzeit

-	Raumbuchung: Vorgang, bei dem ein Nutzer einen freien Raum für einen bestimmten Zeitraum reserviert

-	Filterung: Möglichkeit, die Raumliste nach bestimmten Kriterien einzugrenzen

-	Nutzerrollen: Verschiedene Arten von Nutzern mit unterschiedlichen Rechten (z. B. Studierende, Dozierende, Admins)


### Berechtiugngen (WICHTIG)

- bestimmte Berechtigungen für die Datenbank sowie für die Webanwendung umsetzen , damit man nicht nur einen User hat der alles darf

Bespiel: (ist NOCH NICHT WICHTIG!!!)
-- Haupt-Admin (aus .env oder Standarduser)
-- wird durch POSTGRES_USER und POSTGRES_PASSWORD automatisch erstellt

-- Nur lesender Benutzer 🟠 Unklar wofür?
CREATE USER readonly_user WITH PASSWORD 'readonly123';
GRANT CONNECT ON DATABASE projekt_db TO readonly_user;
GRANT USAGE ON SCHEMA public TO readonly_user;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO readonly_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO readonly_user;

-- App-Benutzer (lesen/schreiben) 🟢 meiner Meinung nach umgesetzt, Datenbank Zugriffe werden über swp_app_rw_role gemacht

CREATE USER app_user WITH PASSWORD 'app123';
GRANT CONNECT ON DATABASE projekt_db TO app_user;
GRANT USAGE, SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_user;



🔴
