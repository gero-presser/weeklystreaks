WeeklyStreaks
Produktbeschreibung | Version 1.0 · bewusst einfach, persönlich und wöchentlich
Die Idee: Kleine, selbst gesetzte Wochenziele sichtbar machen und die Freude an einer langen Serie erfolgreicher Wochen nutzen. Jede Person verwendet ihre eigene App auf dem iPhone. Kein Familienkonto, keine gemeinsame Datenbank und kein App Store.
1. Zielbild
•	Eine installierbare Progressive Web App (PWA) mit eigenem Symbol auf dem iPhone-Home-Bildschirm.
•	Jede Person legt beliebig viele Aktivitäten mit einer Zielhäufigkeit pro Kalenderwoche an.
•	Ein Tippen dokumentiert eine Erledigung; Fortschritt und Wochen-Streak werden sofort aktualisiert.
•	Ein Wochenbericht lässt sich per E-Mail an eine zentrale Adresse senden; zusätzlich gibt es einen vollständigen JSON-Export als Backup.
2. Beispiele
Aktivität	Ziel je Woche	Beispielstand
Gassi gehen	2×	1 von 2
Hasen füttern	7×	5 von 7
Lernen	2×	2 von 2 · erreicht
Joggen	2×	1 von 2
3. Kernfunktionen (MVP)
1.	Aktivitäten anlegen, umbenennen, Zielzahl ändern, archivieren; optional Emoji/Farbe.
2.	Großer „+1 erledigt“-Button je Aktivität; Eintrag mit Datum/Uhrzeit speichern und letzte Eingabe rückgängig machen.
3.	Startseite mit Fortschritt dieser Woche, aktuellem Streak und persönlichem Rekord.
4.	Wochenhistorie mit Kalenderwoche, Soll/Ist, erreicht/nicht erreicht und Streak-Verlauf.
5.	Bericht für abgeschlossene Kalenderwochen anzeigen und über die Mail-App versenden.
6.	Alle Daten als JSON exportieren und aus einer JSON-Datei wiederherstellen.
4. Präzise Regeln für Wochen-Streaks
•	Kalenderwochen laufen Montag 00:00 bis Sonntag 23:59 in der lokalen Zeitzone (ISO-Kalenderwochen).
•	Eine Woche ist erfolgreich, wenn die Zahl der erfassten Erledigungen mindestens dem Wochenziel entspricht. Mehr als das Ziel zählt für den Fortschritt, aber nur als eine erfolgreiche Woche für die Serie.
•	Die laufende Woche zählt erst dann zur Streak, wenn das Ziel erreicht ist; sie beendet eine bestehende Serie nicht vor ihrem Ablauf.
•	Eine nicht erreichte, abgeschlossene Woche unterbricht die Serie. Der Rekord bleibt erhalten.
•	Neue Aktivitäten beginnen mit der Woche ihrer Anlage. Eine Änderung des Wochenziels gilt standardmäßig erst ab der nächsten Woche, damit vergangene Erfolge stabil bleiben.
•	Nachträgliche Korrekturen sind bewusst möglich; Streaks werden aus den gespeicherten Einträgen nachvollziehbar neu berechnet.
5. E-Mail-Bericht und Datensicherung
Zum Wochenabschluss (z. B. Sonntagabend oder am folgenden Montag) erzeugt die App eine lesbare Zusammenfassung mit Profilname, Kalenderwoche, Aktivitäten, Soll/Ist, Zielerreichung und Serienlängen. Der Button „Wochenbericht per E-Mail“ öffnet die Mail-App mit vorausgefülltem Empfänger, Betreff und Nachricht. Die Person bestätigt den Versand selbst.
Wichtig: Eine reine PWA kann ohne Backend keinen zuverlässigen automatischen E-Mail-Versand im Hintergrund garantieren. Ein mailto:-Link kann auch keine JSON-Datei zuverlässig anhängen. Deshalb wird der vollständige JSON-Export separat heruntergeladen und bei Bedarf manuell als Anhang ergänzt. Ein Versand ist kein automatisch verifiziertes Backup.
6. Technik und Datenschutz
Baustein	Entscheidung
UI	React + TypeScript + Vite
PWA	Manifest + Service Worker, HTTPS-Hosting
Speicher	IndexedDB lokal je Browser/Gerät
Hosting	GitHub Pages (statische Website)
E-Mail	mailto: / Mail-App, ohne Server
Entwicklung	VS Code + GitHub Copilot Agent Mode
Daten liegen zunächst nur auf dem jeweiligen Gerät und werden nicht zwischen Nick, Bob und anderen Personen synchronisiert. Browserdatenlöschung, Gerätewechsel oder private Browsermodi können Datenverlust verursachen. Die PWA sollte keine sensiblen Inhalte erfassen; die zentrale E-Mail-Adresse wird vom Benutzer konfiguriert. Ein öffentlich erreichbarer Hosting-Link macht nicht die lokal gespeicherten Daten öffentlich.
7. Bewusst nicht in Version 1
Keine Benutzerkonten, kein gemeinsames Dashboard, kein GPS, keine Push-Nachrichten, kein automatischer Mailversand, keine Cloud-Synchronisation, keine Rangliste. Erweiterungen erst nach dem ersten Praxistest.
8. Akzeptanzkriterien
•	Vier Beispielaktivitäten lassen sich anlegen und unabhängig zählen.
•	Eine Wochenziel-Erreichung wird korrekt berechnet, auch über Jahreswechsel und bei ISO-KW 1.
•	Ein erfolgloser Wochenabschluss unterbricht die Serie; eine noch laufende Woche nicht.
•	Nach Neuladen bleiben alle Einträge erhalten; Export und Import reproduzieren denselben Stand.
•	Auf dem iPhone kann die Website über Safari zum Home-Bildschirm hinzugefügt und sinnvoll bedient werden.
•	Der Wochenbericht enthält richtige Werte; der E-Mail-Versand benötigt eine bewusste Bestätigung.
9. Später denkbare Erweiterungen
Optionale Erinnerungen, Export-Erinnerung beim Wochenwechsel, CSV-Auswertung, gemeinsame Familienansicht oder ein kleiner Server für automatisierte Berichte. Jede Erweiterung wird separat bewertet, um den einfachen Charakter zu bewahren.
