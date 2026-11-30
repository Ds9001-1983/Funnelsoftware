# Externe Dienste und Datenflüsse

Stand der Codeprüfung: 09.11.2026, Basis Main `58c5dcb` mit R13-Änderungen.
Dieses Verzeichnis beschreibt mögliche Verarbeitungspfade. Es ist kein Nachweis,
dass jeder Dienst aktiv ist, ein Vertrag abgeschlossen wurde oder eine bestimmte
Region/Frist im jeweiligen Konto eingestellt ist. Produktionskonfiguration und
Anbieterkonten wurden für diese Prüfung nicht ausgelesen. Keine echten
API-Schlüssel oder Kundendaten wurden für Tests eingesetzt.

## Verzeichnis

| Dienst / Auswahl | Auslöser und übermittelte Daten | Einordnung und Nachweisbedarf |
| --- | --- | --- |
| Hetzner | Hosting von Anwendung, Datenbank, Medien und Sicherungen nach Infrastrukturkonfiguration. | Infrastruktur-Auftragsverarbeitung; tatsächlichen AVV/TOM und gebuchte Standorte abgleichen. Angefragte Unterlagen liegen dem Betreiber noch nicht vor. |
| Alfahosting / konfigurierter SMTP-Server | Konto-, Support- und Recruiting-E-Mails: Empfänger, Absender/Antwortadresse, Betreff, Nachricht; Supportbilder/Anhänge, wenn mitgesendet. | Mail-Auftragsverarbeitung; konkrete Mailleistung, AVV/TOM und Postfach-/Empfängeraufbewahrung nachweisen. Eine gelöschte Mailjob-Zeile löscht keine Empfängerkopie. |
| Stripe | Checkout/Kundenportal: Konto-E-Mail, Name und interne Nutzer-ID als Metadatum; Zahlungsdaten werden im Checkout erhoben. | Zahlungs-/Kontofluss, kein automatischer Upload des Lead-Bestands. Rollen, einschlägige Gesellschaft, Bedingungen und etwaige Transfers anhand des tatsächlich genutzten Kontos prüfen. |
| Plattform-Meta | Eigene Marketingereignisse, soweit die freigegebene Funktion und der getrennte Plattform-Consent dies zulassen. | Vom Kunden-Meta-Pixel getrennt prüfen; Daten und Widerruf siehe `server/capi.ts`, Consent-Routen und Datenschutzerklärung. Keine pauschale Anbieterzertifizierung aus dem Logo ableiten. |
| Kunden-Meta / GTM | Vom Kunden konfigurierte Dienste nach den jeweiligen Consent-Gates; je Ereignis Matching-/Verbindungsdaten und Ereignisparameter. GTM kann weitere Tags laden. | Kundenwahl ersetzt keine Rollen-, Vertrags- oder Consent-Prüfung. Konkret konfigurierte Tags und Ziele gehören in die Hinweise des jeweiligen Funnels. |
| Kunden-Webhooks | Nach Lead-Eingang: Funnel-ID/-Name, Lead-ID, Zeit, Kontaktfelder, Nachricht, Antworten und Quelle; optional HMAC-Signatur. | Vom Kunden gewählter Empfänger; vollständiges Payload in `server/webhooks.ts`. Nicht automatisch ein von Trichterwerk beauftragter Unterauftragsverarbeiter. Keine Standardaussage über Region oder Löschfrist möglich. |
| Videos / Termine / weitere Einbettungen | Browser lädt die vom Kunden gewählte Ressource nach dem jeweiligen Embed-/Consent-Ablauf; dabei Verbindungsdaten und ggf. weitere Anbieterzustände. | Anbieter, tatsächliche URL und gesetzte Cookies pro Funnel prüfen. Die Schnittstelle selbst belegt keine Einwilligung oder Drittlandgarantie. |
| Anthropic API | Ausdrücklicher Verbindungstest oder Generierung mit hinterlegtem Kundenschlüssel; siehe Datenfluss unten. | Kundengewählter KI-Empfänger. Gesellschaft, Vertrag, Modellbedingungen, Aufbewahrung und Transfergrundlage sind kontospezifisch nachzuweisen. |
| OpenAI API | Wie Anthropic; direkte Verbindung nutzt `api.openai.com/v1/chat/completions` mit `store: false`. | Keine Zusage zu Zero Data Retention, Modelltraining oder EU-Region aus diesem Parameter ableiten. Der Standard-Endpunkt erzwingt keine EU-Verarbeitung. |
| Eigener kompatibler KI-Endpunkt | Gleiche Nutzereingaben an die konfigurierte Basisadresse; API-Kompatibilität bezeichnet nur das Protokoll. | Betreiber und Bedingungen können beliebig abweichen. Keine automatische Gleichsetzung mit OpenAI oder dessen Verträgen. Vollständige Empfängerprüfung erforderlich. |
| Sentry | Nur bei gesetztem `SENTRY_DSN`: manuell ausgelöste feste Fehlerkategorien, zufällige Ereignis-ID und Zeit; SDK-/Verbindungsmetadaten. | Optionale Betriebsüberwachung, keine Erfassung des Lead-Bestands. Vor Aktivierung Vertrag, Projektregion, Frist, Rollen und Übermittlungsgarantien dokumentieren. Kein Aktivierungsnachweis in diesem Review. |

Codebelege: [KI](../server/ai.ts), [API-Routen](../server/routes.ts),
[Schlüsselverschlüsselung](../server/crypto.ts), [Stripe](../server/stripe.ts),
[E-Mail](../server/email.ts), [Webhooks](../server/webhooks.ts),
[Meta](../server/capi.ts), [Sentry-Filter](../server/error-reporting.ts).

## KI: nachvollziehbarer Ablauf

1. **Speichern:** Browser sendet Anbieter, Modell, Schlüssel und optional Basisadresse
   an Trichterwerk. Der Schlüssel liegt AES-256-GCM-verschlüsselt in
   `ai_credentials`; Anbieter, Modell, Basisadresse und letzte vier Schlüsselzeichen
   sind Metadaten. Verschlüsselungsgrundlage ist `AI_ENCRYPTION_KEY`, ersatzweise
   `SESSION_SECRET`. Keine Ende-zu-Ende-Verschlüsselung: der Server entschlüsselt
   den Schlüssel zur Nutzung. Beim Speichern gibt es keinen Anbieteraufruf.
2. **Verbindungstest:** Die gespeicherte Verbindung wird mit technischem Systemtext,
   `ping`, Modell und Authentifizierungsheader angesprochen. Anbieter können dafür
   Kosten und Verbindungsdaten erfassen. Ungespeicherte Änderungen im Formular
   beeinflussen diesen Test nicht; die Oberfläche nennt deshalb den gespeicherten
   Empfänger ausdrücklich.
3. **Generieren:** Beschreibung (max. 2.000 Zeichen), optionale Zielgruppe (max. 500),
   Seitenzahl und feste Systemvorgaben gehen über den Server an den Anbieter.
   Schlüssel nur im Authentifizierungsheader. Kein automatischer Zugriff auf
   Leads, Bewerbungen, Konto-E-Mail oder Funnel-Name. Vom Nutzer eingefügte
   personenbezogene Daten würden trotzdem übertragen; die Oberfläche fordert
   allgemeine Beschreibungen ohne Personenbezug und Geheimnisse.
4. **Reparatur:** Maximal ein weiterer Generierungsaufruf bei ungültiger
   Ausgabestruktur, mit ursprünglichen Eingaben und Schemahinweisen. Der rohe
   vorherige Anbietertext wird nicht erneut versendet.
5. **Ergebnis:** Client übernimmt die validierte Ausgabe und erstellt einen
   Funnel-Entwurf. Die ersten 200 Zeichen der getrimmten Beschreibung werden
   zur Funnel-Beschreibung. Generierte Inhalte können Eingaben wiedergeben.
   Keine separate Prompt-Historientabelle, kein automatisches Publizieren.
6. **Entfernen:** „Entfernen“ löscht die gespeicherte Verbindung, keine erzeugten
   Funnels oder Anbieterkopien. Kontolöschung/Sicherungsbereinigung folgen den
   bestehenden Verfahren. Eine Löschanfrage an den KI-Anbieter wird damit nicht
   automatisch gestellt oder bestätigt.

Die Verbindung wird vor der Generierung abgefragt. Bei Ladefehler oder fehlender
Konfiguration bleibt der Versandknopf gesperrt. Dies ist keine zusätzliche
Datenschutz-Einwilligung und kein Nachweis eines Anbieter-Vertrags.

## Technische Begrenzungen

- Alle KI-Aufrufe folgen keinen HTTP-Weiterleitungen. Ein Redirect wird als
  Anbieterfehler behandelt. Die Basisadresse muss direkt auf die gewünschte
  API zeigen; Zugangsdaten, Queryparameter und Fragmente sind dort unzulässig.
  Authentifizierung gehört ausschließlich ins Schlüsselfeld. Ungültige bereits
  gespeicherte Adressen scheitern auch zur Laufzeit.
- Fehlende Basisadresse bei einem kompatiblen Anbieter führt zu einem Fehler,
  nicht zu einem stillen Versand an OpenAI.
- Parser- und Netzwerkfehler werden in feste Fehlertexte übersetzt. API-Routen
  protokollieren keine rohen KI-Ausnahmen. Der bestehende Request-Logger schreibt
  keine Response-Bodies. Das ist kein Nachweis einer vollständigen Bereinigung
  sämtlicher lokaler Betriebslogs anderer Funktionen.
- Sentry erhält nur zwei feste Kategorien. Keine Fehlertexte, Stacktraces,
  Request-/Nutzerdaten, Breadcrumbs oder Anhänge im freigegebenen Ereignis.
  Standardintegrationen, Tracing, Logs und Client-Reports sind deaktiviert.
  Die SDK-Hülle und die Netzwerkverbindung enthalten weiterhin technische
  Informationen. Dies ist keine Anonymitäts- oder Standortgarantie.
- **Offene Sicherheitsnacharbeit:** Die bestehende Prüfung eigener KI-Adressen
  blockiert einzelne lokale Adressformen, aber bindet DNS-Auflösung nicht an
  die tatsächlich aufgebaute Verbindung. Das ist kein vollständiger SSRF-Schutz.
  Webhook-Ziele und deren Redirect-/Adressbehandlung benötigen ebenfalls eine
  gesonderte Prüfung. Der vorliegende Nachweis bestätigt nur die konkret
  getesteten Grenzen und keinen allgemeinen Schutz beliebiger Zieladressen.

## Anbieterquellen und Kontonachweise

Offizielle Quellen am 09.11.2026 geprüft:

- [OpenAI API Data Controls](https://developers.openai.com/api/docs/guides/your-data):
  Speicherverhalten hängt von Endpunkt, Modell und Kontoeinstellungen ab.
  `store: false` ersetzt keine Prüfung von Missbrauchslogs, Cache-Bedingungen oder
  vertraglichen Zusagen. Keine Verwendung der ChatGPT-Verbraucherbedingungen
  als Nachweis für das API-Konto.
- [Anthropic API-Aufbewahrung](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data):
  Standardregeln haben Ausnahmen, etwa Vertrags-, Modell-, Sicherheits- und
  gesetzliche Aufbewahrung. Keine pauschale feste Löschzusage übernommen.
- [Sentry Node-Konfiguration](https://docs.sentry.io/platforms/javascript/guides/node/configuration/options/),
  [Sentry DPA](https://sentry.io/legal/dpa/) und
  [Sentry-Datenschutz](https://sentry.io/privacy/):
  SDK-Optionen mit der installierten 10.x-Version abgeglichen. Eine öffentliche
  DPA-Seite beweist weder den Abschluss noch die Einstellungen unseres Projekts.

Vor der produktiven Nutzung eines bisher ungeprüften Empfängers festhalten:
konkrete Gesellschaft und Konto, Zweck/Daten, Rollen, angenommene Vertragsfassung,
Regionen und weitere Empfänger, Lösch-/Aufbewahrungsregeln einschließlich Ausnahmen,
Übermittlungsgrundlage und erforderliche Informationen/Weisungen. Nachweise privat
ablegen; keine Schlüssel oder Kundendaten in Git/PRs. Der Betreiber verantwortet
die tatsächliche Betriebsentscheidung. Relevante Unterlagen fehlen weiterhin.

## Abgleich mit Verträgen und Rollout

Die öffentlichen KI-/Sentry-Hinweise sind in diesem Branch vorbereitet.
Die KI-Klausel in `shared/legal/2026-11-09.ts`, Ziffer 8 des AVV-Entwurfs in
[PR #183](https://github.com/Ds9001-1983/Funnelsoftware/pull/183), nennt denselben
Datenfluss und grenzt Kundendienste von eigenen Unterauftragsverarbeitern ab.
Der dortige Stand ist noch nicht produktiv. Der bisherige öffentliche AVV auf
Main enthält diese Präzisierung nicht und listet Rollen teilweise pauschal.

Daher den R13-Rollout mit der Vertrags-/Hinweisfreigabe aus PR #183 abstimmen;
historische angenommene Fassungen nicht nachträglich verändern. Kein Anbieter
wird durch dieses Dokument als genehmigt oder geprüft ergänzt. Für Sentry sind
vor Aktivierung die konkreten Projekt- und Vertragsnachweise zu vervollständigen;
die allgemeinen Hinweise allein sind keine abschließende Betriebsfreigabe.
