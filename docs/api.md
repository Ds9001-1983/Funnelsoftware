# Trichterwerk-API: Funnels per Schnittstelle bauen

Mit einem API-Key legt ein Programm oder ein KI-Assistent (zum Beispiel Claude Code) Funnels im eigenen Trichterwerk-Konto an, veröffentlicht sie und ordnet sie Kundenbereichen zu. Die API nutzt dieselben Endpunkte wie der Editor im Browser. Ein Key ersetzt aber keine Anmeldung: Er öffnet nur die unten genannten Routen.

## Zugang

- API-Keys gibt es im Enterprise-Plan (und für Plattform-Admins) unter **Einstellungen → API**.
- Der Key wird nur einmal angezeigt. Er gehört in eine Umgebungsvariable (`TRICHTERWERK_API_KEY`), nie in ein Repository, ein Ticket oder einen Chat.
- Jede Anfrage trägt den Header `Authorization: Bearer tw_live_…`. Ein CSRF-Token ist dann nicht nötig.
- Basis-URL ist immer `https://trichterwerk.de`. Kundendomains nehmen keine API-Anfragen an.
- Limit: 600 Anfragen je 15 Minuten und Key. Höchstens 10 Keys je Konto.
- Bei Verdacht auf ein Leck den Key in den Einstellungen löschen. Er ist sofort ungültig.

## Was ein Key darf

| Methode | Pfad | Zweck |
| --- | --- | --- |
| GET | `/api/auth/user` | Prüfen, für welches Konto der Key gilt |
| GET | `/api/funnels`, `/api/funnels/:id` | Funnels auflisten und lesen |
| GET | `/api/funnels/check-slug?slug=…` | Prüfen, ob eine Adresse frei ist |
| GET | `/api/funnels/:id/revisions`, `/api/funnels/:id/metrics` | Versionen und Kennzahlen |
| POST | `/api/funnels` | Funnel als Entwurf anlegen |
| PATCH | `/api/funnels/:id` | Bearbeiten und veröffentlichen |
| POST | `/api/funnels/:id/clone` | Funnel kopieren |
| POST | `/api/uploads` | Bild hochladen (multipart, Feld `file`, JPEG/PNG/WebP/GIF) |
| GET, POST | `/api/workspaces` | Kundenbereiche auflisten und anlegen |
| GET, PATCH | `/api/workspaces/:id` | Kundenbereich lesen und umbenennen |
| GET, PUT | `/api/workspaces/:id/funnels` | Zugeordnete Funnels lesen und setzen |
| GET | `/api/workspaces/:id/members` | Kundenzugänge lesen |
| POST | `/api/workspaces/:id/invitations` | Kunden einladen (verschickt eine Mail) |
| PUT | `/api/recruiting/funnels/:id/pipeline` | Board-Spalten setzen |
| GET, PUT | `/api/recruiting/funnels/:id/rules` | Automatische Mails (z. B. Eingangsbestätigung) |

Alles andere antwortet mit `403` und `"code": "API_KEY_SCOPE"`: Leads, Löschen, Konto, Abrechnung, Exporte, API-Keys selbst und der Admin-Bereich.

## Ablauf: Anfrage-Funnel für einen Betrieb

### 1. Funnel anlegen

```bash
curl -s https://trichterwerk.de/api/funnels \
  -H "Authorization: Bearer $TRICHTERWERK_API_KEY" -H "Content-Type: application/json" \
  -d @funnel.json
```

`funnel.json` enthält `name`, `pages` und `theme` (siehe Format unten). Der Funnel entsteht immer als Entwurf. Die Antwort enthält `id`, `uuid`, `editVersion` und `documentVersion`.

### 2. Bearbeiten und veröffentlichen

Schreibende Änderungen nutzen den Entwurfsschutz des Editors: Erst den aktuellen Stand lesen, dann mit dessen `editVersion` schreiben.

```bash
curl -s https://trichterwerk.de/api/funnels/$ID -H "Authorization: Bearer $TRICHTERWERK_API_KEY"
# → editVersion: 1, documentVersion: 3

curl -s -X PATCH https://trichterwerk.de/api/funnels/$ID \
  -H "Authorization: Bearer $TRICHTERWERK_API_KEY" -H "Content-Type: application/json" \
  -d '{
    "expectedVersion": 1,
    "documentVersion": 3,
    "mutationId": "'"$(uuidgen | tr A-Z a-z)"'",
    "publish": true,
    "status": "published",
    "slug": "ofenwelt-anfrage",
    "impressumUrl": "https://www.betrieb.de/impressum",
    "datenschutzUrl": "https://www.betrieb.de/datenschutz"
  }'
```

- `mutationId` ist je Änderung eine neue UUID. Dieselbe UUID mit anderem Inhalt wird abgelehnt.
- Ohne `publish: true` entsteht ein neuer Entwurf, der Live-Stand bleibt.
- Veröffentlichen verlangt Impressum- und Datenschutz-Link (`LEGAL_LINKS_REQUIRED`), eine bestätigte E-Mail-Adresse und gültige Seiten.
- `409` heißt: Der Funnel wurde inzwischen geändert. Neu lesen und erneut schreiben.
- Öffentlich erreichbar ist der Funnel danach unter `https://trichterwerk.de/f/<slug>` oder der verbundenen Kundendomain.

### 3. Kundenbereich anlegen und zuordnen

```bash
curl -s -X POST https://trichterwerk.de/api/workspaces \
  -H "Authorization: Bearer $TRICHTERWERK_API_KEY" -H "Content-Type: application/json" \
  -d '{"name": "Bergische Ofenwelt", "entryKind": "inquiries"}'
```

`PUT /api/workspaces/:id/funnels` mit `{"funnelIds": [12, 15]}` **ersetzt** die Zuordnung. Vorher mit `GET` die bestehenden IDs lesen und mitschicken. Ein Funnel gehört höchstens zu einem Kundenbereich.

### 4. Eingangsbestätigung an Anfragende

```bash
curl -s -X PUT https://trichterwerk.de/api/recruiting/funnels/$ID/rules \
  -H "Authorization: Bearer $TRICHTERWERK_API_KEY" -H "Content-Type: application/json" \
  -d '{
    "expectedVersion": 0, "trigger": "created", "stageId": null, "enabled": true,
    "senderName": "Bergische Ofenwelt",
    "subject": "Ihre Anfrage ist bei uns eingegangen",
    "body": "Guten Tag {{name}},\n\nvielen Dank für Ihre Anfrage. Wir melden uns innerhalb eines Werktags.\n\nMit freundlichen Grüßen\nIhr Team der Bergischen Ofenwelt",
    "replyToUserId": null
  }'
```

`replyToUserId` darf auf einen angenommenen Kundenzugang des Kundenbereichs zeigen (`GET /api/recruiting/funnels/:id/rules` liefert `replyToOptions`). Dann gehen Antworten direkt an den Betrieb.

### 5. Kunden einladen

`POST /api/workspaces/:id/invitations` mit `{"email": "inhaber@betrieb.de"}`. Die Person bekommt eine Mail, registriert sich kostenlos und sieht danach ihre Anfragen, ändert den Status und bekommt Benachrichtigungen und den Wochenbericht.

## Funnel-Format (Kurzfassung)

Die vollständige Definition steht in `shared/schema.ts` (`funnelPageSchema`, `pageElementSchema`, `themeSchema`). Ein vollständiges Beispiel ist die Vorlage `handwerk-anfrage` in `client/src/lib/templates.ts`.

```json
{
  "name": "Ofenwelt – Kaminofen Anfrage",
  "theme": { "primaryColor": "#B45309", "backgroundColor": "#ffffff", "textColor": "#1a1a1a", "fontFamily": "Inter" },
  "pages": [
    { "id": "start", "type": "welcome", "title": "Ihr neuer Kaminofen", "subtitle": "In 60 Sekunden anfragen",
      "buttonText": "Anfrage starten", "elements": [
        { "id": "hero", "type": "image", "imageUrl": "/uploads/<datei>.webp", "imageAlt": "Kaminofen im Wohnzimmer" },
        { "id": "usp", "type": "list", "listStyle": "check", "listItems": [{ "id": "u1", "text": "Meisterbetrieb aus der Region" }] }
      ] },
    { "id": "leistung", "type": "question", "title": "Was planen Sie?", "buttonText": "Weiter", "elements": [
        { "id": "art", "type": "radio", "label": "Leistung", "options": ["Kaminofen", "Pelletofen", "Kamin", "Schornstein"] }
      ] },
    { "id": "ort", "type": "question", "title": "Wo soll der Ofen stehen?", "buttonText": "Weiter", "elements": [
        { "id": "plz", "type": "input", "label": "PLZ", "placeholder": "Postleitzahl", "required": true,
          "validation": { "type": "postalCode", "serviceArea": "42, 40210-40629", "errorMessage": "Wir arbeiten im Bergischen Land." } }
      ] },
    { "id": "kontakt", "type": "contact", "title": "Wie erreichen wir Sie?", "buttonText": "Anfrage absenden", "elements": [
        { "id": "name", "type": "input", "label": "Ihr Name", "required": true, "mapToLeadField": "name" },
        { "id": "tel", "type": "input", "label": "Telefon", "required": true, "mapToLeadField": "phone", "validation": { "type": "phone" } },
        { "id": "mail", "type": "input", "label": "E-Mail", "required": true, "mapToLeadField": "email", "validation": { "type": "email" } },
        { "id": "rueckruf", "type": "checkbox", "label": "Ich bitte um einen Rückruf unter der angegebenen Telefonnummer zu meiner Anfrage.", "required": true }
      ] },
    { "id": "danke", "type": "thankyou", "title": "Vielen Dank!", "subtitle": "Wir melden uns innerhalb eines Werktags.", "elements": [
        { "id": "termin", "type": "calendar", "calendarProvider": "calendly", "calendarUrl": "https://calendly.com/<betrieb>/beratung", "calendarPrefill": true }
      ] }
  ]
}
```

Regeln, die Fehler vermeiden:

- Seiten-IDs und Element-IDs sind innerhalb des Funnels eindeutig. Seitentypen: `welcome`, `question`, `multiChoice`, `contact`, `calendar`, `thankyou`.
- Die Anfrage wird beim Absenden einer `contact`-Seite gespeichert (oder der Seite direkt vor der Danke-Seite). Danach folgt eine `thankyou`-Seite.
- Kontaktfelder bekommen `mapToLeadField` (`name`, `email`, `phone`, `company`, `message`), damit Benachrichtigungen, Board und Meta-Conversions-API die Werte sicher finden.
- `validation.type`: `text`, `email`, `phone`, `url`, `number`, `postalCode`, `custom`. Für `postalCode` legt `serviceArea` das Einzugsgebiet fest (PLZ-Anfänge, Bereiche, einzelne PLZ). Leer heißt: überall.
- Ein Pflicht-Häkchen (`checkbox`, `required: true`) dokumentiert Wortlaut und Zeitpunkt einer Einwilligung in der Anfrage, etwa für den gewünschten Rückruf.
- Bilder zuerst über `POST /api/uploads` hochladen und die zurückgegebene `url` verwenden. Keine fremden Bild-URLs einbinden.
- Calendly und Cal.com laden erst nach Zustimmung des Besuchers. `calendarPrefill: true` übergibt dabei Name und E-Mail.

## Fehlercodes

| Code | Bedeutung |
| --- | --- |
| `401` | Key fehlt, ist falsch oder gelöscht |
| `403 API_KEY_SCOPE` | Route ist mit einem Key nicht erlaubt |
| `403 EMAIL_NOT_VERIFIED` | Konto-E-Mail noch nicht bestätigt |
| `400 LEGAL_LINKS_REQUIRED` | Impressum- oder Datenschutz-Link fehlt beim Veröffentlichen |
| `400 INVALID_*` | Seiten, Layout, Verweise oder Routing sind ungültig; die Meldung nennt die Stelle |
| `409` | Gleichzeitige Änderung oder Adresse vergeben: neu lesen, erneut schreiben |
| `429` | Limit erreicht, einige Minuten warten |
