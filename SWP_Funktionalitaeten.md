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


**Nächster Termin MITTE Oktober**

**WICHTIG HINWEIS**
ggf. sollten wir zwischendurch aufschreiben was wir bis dahin gemacht haben oder dieses Protokoll der Aufgabenverteilung behalten, um zu zeigen das wir dabei sind!!!

Dazu muss am Ende ein Tätigkeitsbericht geschrieben werden. Deshalb ist das wichtig, immer zu dokumentieren, was wir gemacht haben! 

Wie diese Dokumentation stattfindet und ob weiter github und .md Dateien genutzt werden, muss abgeklärt werden, vllt. über ein neues Tool und das hier wird mit copy-/past übernommen


------------------------------------------------------------------------------------------------


# Allgemein Anforderungen!


# Funktionale Anforderungen
1.	Benutzerregistrierung und -anmeldung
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


### Berechtiugngen (eventuell erstmal nicht soo relevant)

- bestimmte Berechtigungen für die Datenbank sowie für die Webanwendung umsetzen , damit man nicht nur einen User hat der alles darf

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

