# Delta · Soll-Ist-IQ

Controlling-Anwendung für Mandanten von Soll-Ist-IQ: Liquidität, Controlling, Planung, Budgets und Freigaben, Obligo, Betrieb und Berichte. Der aktuelle Stand ist ein Prototyp mit Musterdaten.

| Ordner | Inhalt |
| --- | --- |
| `app/` | Anwendung ohne Build-Schritt: `index.html`, `import.html`, `assets/` und Importvorlagen in `vorlagen/` |
| `datenbank/` | PostgreSQL-Schema mit Mandantentrennung und Zeilenrechten, Grunddaten, Prüfungen (siehe `datenbank/LIESMICH.md`) |
| `dokumentation/` | Erzeugung des Regelwerks (alle Beurteilungsregeln und Formeln) aus dem Code; Ergebnis in `app/regelwerk/`, in Delta unter Verwaltung → Regelwerk |
| `.github/workflows/` | automatische Prüfungen bei jeder Änderung |
| `netlify.toml` | Veröffentlichung: Netlify stellt den Ordner `app/` bereit |

## Arbeitsweise

- `main` ist der veröffentlichte Stand. Jede Änderung an `main` veröffentlicht Netlify automatisch.
- Größere Änderungen entstehen auf einem eigenen Zweig und kommen per Pull Request nach `main`. Netlify zeigt für jeden Pull Request eine Vorschau unter einer eigenen Adresse.
- Vor dem Übernehmen müssen die Prüfungen grün sein: Syntax der Anwendung, Zeilenrechte und Obligo in der Datenbank, Regelwerk aktuell.

## Wichtig

- Keine Zugangsdaten, Schlüssel oder echten Mandantendaten in dieses Repository legen. Der Supabase-Service-Schlüssel gehört nur in die Umgebungsvariablen der Server, nie in `app/`.
- Alles in `app/` ist für jeden mit Zugang zur Netlify-Seite abrufbar, auch `app/regelwerk/`: Die Seite Regelwerk ist nur für Administrator und Berater sichtbar, die Dateien selbst sind bis zur Anmeldung über die Datenbank (Stufe 2) aber über ihre Adresse erreichbar. Die Ordner `datenbank/` und `dokumentation/` werden nicht veröffentlicht.
