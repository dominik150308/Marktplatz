# Resterl

Marktplatz für Baumaterial-Reste: Finde genau die Fliese, den Farbton oder den Boden, den du schon verbaut hast.

## Funktionen

- Konto mit E-Mail und Passwort (inkl. Passwort zurücksetzen)
- Inserate mit bis zu 5 Fotos (Standortdaten werden im Browser entfernt)
- Kostenlose Foto-Erkennung direkt im Browser (Texterkennung mit Tesseract.js + Farberkennung): liest Hersteller, Format und Menge von Etiketten. Optional: Claude-API über die Edge Function, falls `ANTHROPIC_API_KEY` gesetzt ist
- Suche nach Begriff, Kategorie und Umkreis (über die Postleitzahl, ohne Standort-Tracking)
- Suchaufträge mit automatischen Treffern in Echtzeit
- Chat zwischen Käufer und Verkäufer in Echtzeit
- Kaufanfragen im Chat: Käufer schickt Betrag, Verkäufer nimmt an oder lehnt ab (Annahme reserviert die Anzeige automatisch)
- Status: aktiv, reserviert, verkauft
- Inserate melden (Meldeweg nach Digital Services Act)
- Datenexport und Kontolöschung (DSGVO)
- Anzeigen laufen nach 60 Tagen ab und lassen sich verlängern
- Merkliste (im Browser gespeichert)
- Admin-Bereich (`#/admin`): Meldungen prüfen, Anzeigen mit Begründung entfernen, Nutzer sperren
- Vorlagen für Impressum, Datenschutzerklärung und Nutzungsbedingungen

## Aufbau

| Teil | Technik |
| --- | --- |
| Website | HTML, CSS, JavaScript ohne Build-Schritt (`index.html`, `js/`, `css/`) |
| Backend | Supabase, Projekt `nachkauf-finder`, Region Frankfurt (eu-central-1) |
| Datenbank | `supabase/migrations/` – Tabellen, Sicherheitsregeln (RLS), Trigger |
| KI | Edge Function `supabase/functions/erkennen` |
| Hosting | Netlify (https://resterl.netlify.app), automatisch bei jedem Push auf `main` |

`vendor/supabase.js` ist die gebündelte Supabase-Bibliothek (v2), damit die Seite ohne externe CDNs läuft.

## Einmalige Einrichtung

1. **Hosting:** Netlify-Projekt „resterl“ ist mit diesem Repo verbunden. Jeder Push auf `main` geht automatisch online.
2. **Supabase-Adressen:** Supabase → Authentication → URL Configuration
   - Site URL: die GitHub-Pages-Adresse, z. B. `https://resterl.netlify.app/`
   - Redirect URLs: dieselbe Adresse hinzufügen
3. **KI-Schlüssel:** Supabase → Edge Functions → Secrets → `ANTHROPIC_API_KEY` mit deinem Schlüssel aus der Anthropic Console anlegen.
   Ohne Schlüssel funktioniert alles, nur die KI-Erkennung meldet „Bitte Daten von Hand eintragen“.
4. **Rechtliches:** In `js/config.js` die Angaben unter `BETREIBER` ausfüllen und die Texte in `js/legal.js` vor dem öffentlichen Start prüfen lassen.

## Lokal testen

```bash
python3 -m http.server 8000
# dann http://localhost:8000 öffnen
```

Für Bestätigungs-Mails lokal zusätzlich `http://localhost:8000` als Redirect URL in Supabase eintragen.

## Admin

Admins stehen in der Tabelle `admins` (Spalte `user_id`). Neuen Admin eintragen:

```sql
insert into public.admins (user_id) select id from auth.users where email = 'deine@mail.at';
```

Danach erscheint nach dem Neuladen der Menüpunkt „Admin“.

## Hinweis E-Mails

Supabase verschickt im Gratis-Tarif nur wenige Mails pro Stunde. Für den echten Start unter
Authentication → Emails einen eigenen SMTP-Anbieter eintragen.
