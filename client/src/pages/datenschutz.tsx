import { PlatformPrivacyChoice } from "@/components/PlatformPrivacyChoice";
import { resetCookieConsent } from "@/components/cookie-consent";
import { Link } from "wouter";
import { usePageMeta } from "@/hooks/use-document-title";
import { ArrowLeft, Mail, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { aiTransferSummary, aiInputGuidance, aiStorageSummary, aiTestSummary } from "@shared/ai-disclosure";

export default function Datenschutz() {
  usePageMeta({
    title: "Datenschutzerklärung",
    description: "Informationen zur Verarbeitung personenbezogener Daten bei Trichterwerk und zu Ihren Datenschutzrechten.",
    canonical: "/datenschutz",
  });

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100">
      {/* Header */}
      <header className="border-b bg-white/80 backdrop-blur-sm sticky top-0 z-50">
        <div className="container mx-auto px-4 py-4">
          <Link href="/">
            <Button variant="ghost" className="gap-2">
              <ArrowLeft className="h-4 w-4" />
              Zurück zur Startseite
            </Button>
          </Link>
        </div>
      </header>

      {/* Content */}
      <main className="container mx-auto px-4 py-12 max-w-3xl">
        <Card className="shadow-lg">
          <CardContent className="p-8 md:p-12">
            <h1 className="text-3xl font-bold text-slate-900 mb-8">Datenschutzerklärung</h1>

            {/* Produkt-Info */}
            <section className="mb-8 p-4 bg-purple-50 rounded-lg border border-purple-100">
              <p className="text-purple-800 font-medium">
                Trichterwerk ist ein Produkt von SUPERBRAND.marketing
              </p>
            </section>

            {/* 1. Datenschutz auf einen Blick */}
            <section className="mb-8">
              <h2 className="text-xl font-semibold text-slate-800 mb-4">
                1. Datenschutz auf einen Blick
              </h2>
              <h3 className="text-lg font-medium text-slate-700 mb-2">Allgemeine Hinweise</h3>
              <p className="text-slate-600 text-sm leading-relaxed mb-4">
                Die folgenden Hinweise geben einen einfachen Überblick darüber, was mit Ihren 
                personenbezogenen Daten passiert, wenn Sie diese Website besuchen. Personenbezogene 
                Daten sind alle Daten, mit denen Sie persönlich identifiziert werden können.
              </p>
              <h3 className="text-lg font-medium text-slate-700 mb-2">Datenerfassung auf dieser Website</h3>
              <p className="text-slate-600 text-sm leading-relaxed mb-2">
                <strong>Wer ist verantwortlich für die Datenerfassung auf dieser Website?</strong>
              </p>
              <p className="text-slate-600 text-sm leading-relaxed mb-4">
                Die Datenverarbeitung auf dieser Website erfolgt durch den Websitebetreiber. 
                Dessen Kontaktdaten können Sie dem Impressum dieser Website entnehmen.
              </p>
              <p className="text-slate-600 text-sm leading-relaxed mb-2">
                <strong>Wie erfassen wir Ihre Daten?</strong>
              </p>
              <p className="text-slate-600 text-sm leading-relaxed mb-4">
                Ihre Daten werden zum einen dadurch erhoben, dass Sie uns diese mitteilen. 
                Hierbei kann es sich z.B. um Daten handeln, die Sie in ein Kontaktformular eingeben. 
                Andere Daten werden automatisch oder nach Ihrer Einwilligung beim Besuch der Website 
                durch unsere IT-Systeme erfasst. Das sind vor allem technische Daten (z.B. Internetbrowser, 
                Betriebssystem oder Uhrzeit des Seitenaufrufs).
              </p>
              <p className="text-slate-600 text-sm leading-relaxed mb-2">
                <strong>Wofür nutzen wir Ihre Daten?</strong>
              </p>
              <p className="text-slate-600 text-sm leading-relaxed">
                Ein Teil der Daten wird erhoben, um eine fehlerfreie Bereitstellung der Website zu 
                gewährleisten. Andere Daten können zur Analyse Ihres Nutzerverhaltens verwendet werden.
              </p>
            </section>

            {/* 2. Verantwortliche Stelle */}
            <section className="mb-8">
              <h2 className="text-xl font-semibold text-slate-800 mb-4">
                2. Verantwortliche Stelle
              </h2>
              <p className="text-slate-600 text-sm leading-relaxed mb-4">
                Die verantwortliche Stelle für die Datenverarbeitung auf dieser Website ist:
              </p>
              <div className="text-slate-600 text-sm space-y-1 mb-4">
                <p className="font-semibold text-slate-800">SUPERBRAND.marketing</p>
                <p>Dennis Sasse</p>
                <p>Römerstraße 23</p>
                <p>51674 Wiehl</p>
              </div>
              <div className="space-y-2">
                <a 
                  href="tel:+4915122142057" 
                  className="flex items-center gap-2 text-slate-600 hover:text-purple-600 transition-colors text-sm"
                >
                  <Phone className="h-4 w-4" />
                  <span>015122142057</span>
                </a>
                <a 
                  href="mailto:info@superbrand.marketing" 
                  className="flex items-center gap-2 text-slate-600 hover:text-purple-600 transition-colors text-sm"
                >
                  <Mail className="h-4 w-4" />
                  <span>info@superbrand.marketing</span>
                </a>
              </div>
            </section>

            {/* 3. Hosting */}
            <section className="mb-8">
              <h2 className="text-xl font-semibold text-slate-800 mb-4">
                3. Hosting
              </h2>
              <p className="text-slate-600 text-sm leading-relaxed mb-4">
                Wir hosten die Inhalte unserer Website bei folgendem Anbieter:
              </p>
              <h3 className="text-lg font-medium text-slate-700 mb-2">Externes Hosting</h3>
              <p className="text-slate-600 text-sm leading-relaxed">
                Diese Website wird extern gehostet. Die personenbezogenen Daten, die auf dieser 
                Website erfasst werden, werden auf den Servern des Hosters gespeichert. Hierbei 
                kann es sich v.a. um IP-Adressen, Kontaktanfragen, Meta- und Kommunikationsdaten, 
                Vertragsdaten, Kontaktdaten, Namen, Websitezugriffe und sonstige Daten, die über 
                eine Website generiert werden, handeln.
              </p>
            </section>

            {/* 4. Allgemeine Hinweise und Pflichtinformationen */}
            <section className="mb-8">
              <h2 className="text-xl font-semibold text-slate-800 mb-4">
                4. Allgemeine Hinweise und Pflichtinformationen
              </h2>
              <h3 className="text-lg font-medium text-slate-700 mb-2">Datenschutz</h3>
              <p className="text-slate-600 text-sm leading-relaxed mb-4">
                Die Betreiber dieser Seiten nehmen den Schutz Ihrer persönlichen Daten sehr ernst. 
                Wir behandeln Ihre personenbezogenen Daten vertraulich und entsprechend den 
                gesetzlichen Datenschutzvorschriften sowie dieser Datenschutzerklärung.
              </p>
              <h3 className="text-lg font-medium text-slate-700 mb-2">Hinweis zur verantwortlichen Stelle</h3>
              <p className="text-slate-600 text-sm leading-relaxed mb-4">
                Verantwortliche Stelle ist die natürliche oder juristische Person, die allein oder 
                gemeinsam mit anderen über die Zwecke und Mittel der Verarbeitung von personenbezogenen 
                Daten (z.B. Namen, E-Mail-Adressen o. Ä.) entscheidet.
              </p>
              <h3 className="text-lg font-medium text-slate-700 mb-2">Speicherdauer</h3>
              <p className="text-slate-600 text-sm leading-relaxed mb-4">
                Soweit innerhalb dieser Datenschutzerklärung keine speziellere Speicherdauer genannt 
                wurde, verbleiben Ihre personenbezogenen Daten bei uns, bis der Zweck für die 
                Datenverarbeitung entfällt. Wenn Sie ein berechtigtes Löschersuchen geltend machen 
                oder eine Einwilligung zur Datenverarbeitung widerrufen, werden Ihre Daten gelöscht, 
                sofern wir keine anderen rechtlich zulässigen Gründe für die Speicherung Ihrer 
                personenbezogenen Daten haben.
              </p>
              <h3 className="text-lg font-medium text-slate-700 mb-2">Widerruf Ihrer Einwilligung zur Datenverarbeitung</h3>
              <p className="text-slate-600 text-sm leading-relaxed">
                Viele Datenverarbeitungsvorgänge sind nur mit Ihrer ausdrücklichen Einwilligung 
                möglich. Sie können eine bereits erteilte Einwilligung jederzeit widerrufen. Die 
                Rechtmäßigkeit der bis zum Widerruf erfolgten Datenverarbeitung bleibt vom Widerruf 
                unberührt.
              </p>
            </section>

            {/* 5. Datenerfassung auf dieser Website */}
            <section className="mb-8">
              <h2 className="text-xl font-semibold text-slate-800 mb-4">
                5. Datenerfassung auf dieser Website
              </h2>
              <h3 className="text-lg font-medium text-slate-700 mb-2">Cookies</h3>
              <p className="text-slate-600 text-sm leading-relaxed mb-4">
                Unsere Internetseiten verwenden so genannte „Cookies". Cookies sind kleine 
                Datenpakete und richten auf Ihrem Endgerät keinen Schaden an. Sie werden entweder 
                vorübergehend für die Dauer einer Sitzung (Session-Cookies) oder dauerhaft 
                (permanente Cookies) auf Ihrem Endgerät gespeichert. Session-Cookies werden nach 
                Ende Ihres Besuchs automatisch gelöscht. Permanente Cookies bleiben auf Ihrem 
                Endgerät gespeichert, bis Sie diese selbst löschen oder eine automatische Löschung 
                durch Ihren Webbrowser erfolgt.
              </p>
              <h3 className="text-lg font-medium text-slate-700 mb-2">Server-Log-Dateien</h3>
              <p className="text-slate-600 text-sm leading-relaxed mb-4">
                Der Provider der Seiten erhebt und speichert automatisch Informationen in so 
                genannten Server-Log-Dateien, die Ihr Browser automatisch an uns übermittelt. 
                Dies sind:
              </p>
              <ul className="list-disc list-inside text-slate-600 text-sm space-y-1 mb-4 ml-4">
                <li>Browsertyp und Browserversion</li>
                <li>verwendetes Betriebssystem</li>
                <li>Referrer URL</li>
                <li>Hostname des zugreifenden Rechners</li>
                <li>Uhrzeit der Serveranfrage</li>
                <li>IP-Adresse</li>
              </ul>
              <p className="text-slate-600 text-sm leading-relaxed">
                Eine Zusammenführung dieser Daten mit anderen Datenquellen wird nicht vorgenommen.
              </p>

              <h3 className="text-lg font-medium text-slate-700 mb-2 mt-6">
                Eigene Reichweitenmessung und Widerspruch
              </h3>
              <p className="text-slate-600 text-sm leading-relaxed mb-4">
                Wir werten die Nutzung unserer Marketing-, Rechts- und Registrierungsseiten aus.
                Dafür setzt die Messung keine Besucher-Cookies und verwendet keinen Local Storage.
                IP-Adresse und Browserkennung (User-Agent) werden kurzzeitig verarbeitet, um eine
                <strong> pseudonyme Tageskennung</strong> zu bilden. Diese Ausgangswerte werden
                nicht in der Statistik gespeichert. Die oben beschriebenen Server-Logs sind davon getrennt.
              </p>
              <p className="text-slate-600 text-sm leading-relaxed mb-4">
                Der zufällige Schlüssel für die Tageskennung liegt nur im Arbeitsspeicher und wird
                bei der ersten Messung eines neuen UTC-Tages oder nach einem Serverneustart ersetzt. Die Kennung dient zum
                Zusammenzählen von Aufrufen innerhalb dieses Zeitraums; sie ist keine Garantie
                vollständiger Anonymität. Wir speichern zugelassene Seitenpfade ohne URL-Parameter,
                Ereignistypen, vorgegebene Aktionscodes, eine grobe Geräteklasse und einen aus
                Anfrage-Headern abgeleiteten Ländercode. Freie Kampagnenparameter und Referrer werden
                für neue Ereignisse nicht gespeichert. Abo-Starts und Zahlungen werden als separate
                Ereignisse ohne Konto-ID oder daraus abgeleitete Kennung gezählt.
              </p>
              <p className="text-slate-600 text-sm leading-relaxed mb-4">
                Zweck ist die Verbesserung unserer Seiten und Registrierung. Als Rechtsgrundlage
                ziehen wir unser berechtigtes Interesse nach Art. 6 Abs. 1 lit. f DSGVO heran.
                Die Verarbeitung erfolgt auf unserer eigenen Hosting-Infrastruktur; diese Messung
                übermittelt keine Ereignisse an Google Analytics oder Werbenetzwerke.
                Die Statistiken von Kunden-Funnels und freiwillig aktivierte Marketing-Pixel
                werden getrennt behandelt.
              </p>
              <p className="text-slate-600 text-sm leading-relaxed">
                Sie können der weiteren Reichweitenmessung hier unmittelbar widersprechen.
                Wir beachten außerdem Do Not Track und Global Privacy Control. Der Widerspruch
                stoppt neue Besucher- und Registrierungsereignisse in diesem Browser. Bereits
                gespeicherte Ereignisse werden dadurch nicht automatisch gelöscht. Für Anfragen
                zu gespeicherten Daten können Sie die Kontaktdaten im Impressum nutzen.
              </p>
              <PlatformPrivacyChoice />
            </section>

            {/* 6. Registrierung und Vertragsdaten */}
            <section className="mb-8">
              <h2 className="text-xl font-semibold text-slate-800 mb-4">
                6. Registrierung und Vertragsdaten
              </h2>
              <p className="text-slate-600 text-sm leading-relaxed mb-4">
                Bei der Registrierung eines Kontos verarbeiten wir die von Ihnen angegebenen
                Daten (Benutzername, E-Mail-Adresse, Anzeigename, Passwort in verschlüsselter
                Form) zur Bereitstellung des Dienstes. Rechtsgrundlage ist Art. 6 Abs. 1
                lit. b DSGVO (Vertragserfüllung). Zur Verifizierung Ihrer E-Mail-Adresse und
                für transaktionale Nachrichten (z.B. Passwort-Zurücksetzen, Lead-Benachrichtigungen)
                versenden wir E-Mails über unseren E-Mail-Dienstleister (Alfahosting GmbH,
                Deutschland). Die Daten werden gelöscht, wenn Sie Ihr Konto löschen und keine
                gesetzlichen Aufbewahrungspflichten entgegenstehen.
              </p>
              <p id="inhaltsmeldungen" className="text-slate-600 text-sm leading-relaxed mb-4 scroll-mt-24">
                Über unseren Meldeweg für rechtswidrige Inhalte (trichterwerk.de/inhalt-melden) verarbeiten wir die
                gemeldete Adresse, Ihre Begründung sowie, soweit angegeben, Ihren Namen und Ihre E-Mail-Adresse, um die
                Meldung zu prüfen, Ihnen den Eingang und die Entscheidung mitzuteilen und betroffene Kunden zu
                informieren. Rechtsgrundlage ist Art. 6 Abs. 1 lit. c DSGVO in Verbindung mit Art. 16 und 17 der
                Verordnung (EU) 2022/2065 (Digital Services Act) sowie Art. 6 Abs. 1 lit. f DSGVO. Ihre Kontaktdaten
                geben wir an den betroffenen Kunden nur weiter, wenn Sie einwilligen oder wir gesetzlich dazu
                verpflichtet sind. Entschiedene Meldungen löschen wir nach 12 Monaten.
              </p>
              <p id="funnel-uebergabe" className="text-slate-600 text-sm leading-relaxed mb-4 scroll-mt-24">
                Übergibt ein Kunde einen Funnel an eine andere E-Mail-Adresse, speichern wir diese
                Adresse mit Status und Zeitpunkten der Übergabe und senden eine Benachrichtigung
                an sie. Angezeigt wird die Übergabe nur dem Konto mit dieser bestätigten Adresse.
                Rechtsgrundlage ist gegenüber dem übergebenden Kunden Art. 6 Abs. 1 lit. b DSGVO,
                gegenüber dem Empfänger Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an der
                Zustellung der vom Kunden ausgelösten Übergabe). Beantwortete, zurückgezogene und
                abgelaufene Übergaben löschen wir nach 90 Tagen.
              </p>
            </section>

            {/* 7. Zahlungsabwicklung (Stripe) */}
            <section className="mb-8">
              <h2 className="text-xl font-semibold text-slate-800 mb-4">
                7. Zahlungsabwicklung (Stripe)
              </h2>
              <p className="text-slate-600 text-sm leading-relaxed mb-4">
                Für die Abwicklung von Zahlungen nutzen wir den Zahlungsdienstleister Stripe
                (Stripe Payments Europe, Ltd., 1 Grand Canal Street Lower, Grand Canal Dock,
                Dublin, Irland). Beim Abschluss eines Abonnements werden Zahlungsdaten
                (z.B. Name, E-Mail-Adresse, Rechnungsadresse, Zahlungsmittel) direkt von
                Stripe erhoben und verarbeitet; wir selbst speichern keine vollständigen
                Zahlungsdaten. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO. Stripe kann
                Daten in die USA übermitteln; Stripe ist nach dem EU-US Data Privacy
                Framework zertifiziert. Weitere Informationen:{" "}
                <a href="https://stripe.com/de/privacy" target="_blank" rel="noopener noreferrer" className="text-purple-600 underline">
                  stripe.com/de/privacy
                </a>
              </p>
            </section>

            {/* 8. Meta-Pixel und Reichweitenmessung */}
            <section className="mb-8">
              <h2 className="text-xl font-semibold text-slate-800 mb-4">
                8. Meta-Pixel und Werbeerfolgsmessung
              </h2>

              <h3 className="text-lg font-medium text-slate-700 mb-2">
                Meta-Pixel auf trichterwerk.de
              </h3>
              <p className="text-slate-600 text-sm leading-relaxed mb-4">
                Auf unseren eigenen Marketing-Seiten (Startseite und
                Registrierung) setzen wir den Meta-Pixel mit der Kennung{" "}
                <span className="font-mono">1328032266066211</span> ein, um zu
                messen, ob eine von uns geschaltete Anzeige zu einer
                Registrierung geführt hat. Der Pixel wird{" "}
                <strong>ausschließlich nach Ihrer Einwilligung</strong> in
                Marketing-Cookies geladen (Art. 6 Abs. 1 lit. a DSGVO, § 25
                Abs. 1 TDDDG) und speichert dann die Cookies{" "}
                <span className="font-mono">_fbp</span> und{" "}
                <span className="font-mono">_fbc</span> auf Ihrem Endgerät.
                Empfänger ist Meta Platforms Ireland Limited (Merrion Road,
                Dublin 4, Irland); eine Übermittlung an Meta Platforms, Inc. in
                den USA ist möglich — das Unternehmen ist nach dem EU-US Data
                Privacy Framework zertifiziert. Auf veröffentlichten
                Funnel-Seiten unserer Kunden wird unser Pixel nicht geladen.
              </p>
              <p className="text-slate-600 text-sm leading-relaxed mb-4">
                Zusätzlich übermitteln wir mit Ihrer Marketing-Einwilligung Registrierungen und
                Zahlungen einschließlich späterer Aborechnungen über die Meta Conversions API.
                Zur Registrierung werden Ihre gehashte E-Mail-Adresse, IP-Adresse und
                Browserkennung übermittelt; bei Zahlungen Ihre gehashte E-Mail-Adresse,
                Rechnungskennung, Betrag und Währung. Vor jedem Versand prüfen wir, ob eine
                aktuelle, nicht widerrufene Einwilligung für Ihr Konto vorliegt.
              </p>
              <div id="einwilligung" className="rounded-lg border p-4 mb-6 scroll-mt-24">
                <h3 className="font-medium mb-2">Einwilligung verwalten und widerrufen</h3>
                <p className="text-slate-600 text-sm leading-relaxed mb-3">
                  Wir speichern Ihre Auswahl und deren Fassung bis zu 180 Tage im Browser.
                  Für die Marketing-Zustimmung speichern wir serverseitig die Fassung,
                  den Zeitpunkt, das Ablaufdatum und gegebenenfalls den Widerruf sowie
                  nach Anmeldung eine Zuordnung zu Ihrem Konto. Ein zufälliger HttpOnly-Cookie
                  (tw_marketing_consent) ermöglicht den Widerruf auch nach dem Logout im selben
                  Browser; serverseitig speichern wir nur dessen Hash. Abgelaufene oder
                  widerrufene Nachweise werden nach 365 Tagen beim nächsten stündlichen
                  Bereinigungslauf gelöscht. Bei Kontolöschung werden zugeordnete Nachweise
                  ebenfalls gelöscht. Die Verarbeitung dient der Verwaltung und dem Nachweis
                  Ihrer Einwilligung (Art. 6 Abs. 1 lit. c in Verbindung mit Art. 7 Abs. 1 DSGVO).
                </p>
                <p className="text-slate-600 text-sm leading-relaxed mb-3">
                  Mit dem folgenden Knopf widerrufen Sie die Zustimmung dieses Browsers.
                  Ist sie Ihrem Konto zugeordnet oder sind Sie angemeldet, gilt der Widerruf
                  auch für serverseitige Werbemessung dieses Kontos einschließlich späterer
                  Aborechnungen. Ohne Browser-Cookie melden Sie sich für den kontoweiten
                  Widerruf bitte an oder kontaktieren uns. Bei Verbindungsfehlern bleibt
                  Browser-Tracking gesperrt; ein Hinweis fordert zur Wiederholung auf,
                  bis der Server den Widerruf bestätigt.
                </p>
                <Button variant="outline" onClick={() => void resetCookieConsent()} data-testid="privacy-revoke">
                  Tracking-Einwilligung widerrufen
                </Button>
              </div>

              <h3 className="text-lg font-medium text-slate-700 mb-3 mt-6 border-t border-slate-200 pt-4">
                Tracking auf veröffentlichten Funnel-Seiten
              </h3>
              <h4 className="text-base font-medium text-slate-700 mb-2">Google Tag Manager</h4>
              <p className="text-slate-600 text-sm leading-relaxed mb-4">
                Auf ihrer eigenen, verifizierten Domain können Betreiber von Funnels den Google Tag Manager (Google Ireland Limited,
                Gordon House, Barrow Street, Dublin 4, Irland) einbinden. Der Tag Manager
                wird ausschließlich geladen, wenn Sie über den Cookie-Banner in Analyse-
                oder Marketing-Cookies eingewilligt haben (Art. 6 Abs. 1 lit. a DSGVO,
                § 25 Abs. 1 TDDDG). Ihre Einwilligung können Sie jederzeit über den Link
                „Cookie-Einstellungen" im Seitenfuß widerrufen. Die Auswahl gilt nur für diesen
                Funnel und wird nicht von unserer Plattform oder einem anderen Kunden-Funnel
                übernommen. Änderungen der hinterlegten Anbieter- und Tracking-Einstellungen
                erfordern eine neue Auswahl. Der Betreiber muss die tatsächlich eingesetzten
                Dienste in seinen Datenschutzhinweisen nennen und seine Tags entsprechend
                Ihrer Auswahl konfigurieren.
              </p>
              <h4 className="text-base font-medium text-slate-700 mb-2">Meta Conversions API</h4>
              <p className="text-slate-600 text-sm leading-relaxed mb-4">
                Sofern der Betreiber eines Funnels die Meta Conversions API aktiviert hat
                und Sie in Marketing-Cookies eingewilligt haben, übermitteln wir bei einer
                Formular-Übermittlung Ereignisdaten (E-Mail-Adresse, Telefonnummer, Name —
                jeweils SHA-256-gehasht — sowie IP-Adresse und User-Agent) serverseitig an
                Meta Platforms Ireland Limited (Merrion Road, Dublin 4, Irland) zur
                Messung und Optimierung von Werbekampagnen. Rechtsgrundlage ist Ihre
                Einwilligung (Art. 6 Abs. 1 lit. a DSGVO). Ohne Einwilligung findet keine
                Übermittlung statt; die erteilte Einwilligung wird zum Nachweis gespeichert.
              </p>
            </section>

            <section className="mb-8">
              <h2 className="text-xl font-semibold text-slate-800 mb-4">Externe Inhalte und Empfehlungen</h2>
              <p className="text-slate-600 text-sm leading-relaxed mb-4">
                Videos von YouTube und Vimeo sowie Termin-Kalender von Calendly und Cal.com
                stellen erst nach „Inhalt laden“ eine Verbindung zum jeweiligen Anbieter her.
                Der Hinweis am Inhalt nennt Anbieter, Datenverarbeitung und Datenschutzerklärung.
                Die Aktivierung gilt nur für diesen Inhalt bis zum Neuladen der Seite; ein
                Widerruf der Tracking-Auswahl beendet ebenfalls die eingebetteten Inhalte.
              </p>
              <p className="text-slate-600 text-sm leading-relaxed">
                Ein Empfehlungscode in der Registrierungs-URL wird bei der Registrierung zur
                Zuordnung zum empfehlenden Partner verarbeitet. Wir speichern dafür keinen
                Empfehlungscode dauerhaft im Browser. Eine für Analysezwecke gespeicherte
                A/B-Test-Zuweisung in einem Kunden-Funnel setzt dessen Analyse-Einwilligung voraus.
              </p>
            </section>

            {/* 9. Funnel-Formulare (Lead-Daten) */}
            <section className="mb-8">
              <h2 className="text-xl font-semibold text-slate-800 mb-4">
                9. Funnel-Formulare (Lead-Daten)
              </h2>
              <p className="text-slate-600 text-sm leading-relaxed mb-4">
                Wenn Sie auf einer mit Trichterwerk erstellten Funnel-Seite ein Formular
                ausfüllen, werden die eingegebenen Daten (z.B. Name, E-Mail-Adresse,
                Telefonnummer, Antworten) an den jeweiligen Betreiber des Funnels
                übermittelt. Verantwortlicher im Sinne der DSGVO ist der im Impressum
                der Funnel-Seite genannte Betreiber; Trichterwerk verarbeitet diese
                Daten als Auftragsverarbeiter (Art. 28 DSGVO) im Auftrag des Betreibers.
              </p>
            </section>

            {/* 10. Auftragsverarbeitung */}
            <section className="mb-8">
              <h2 className="text-xl font-semibold text-slate-800 mb-4">
                10. Auftragsverarbeitung (für Trichterwerk-Kunden)
              </h2>
              <p className="text-slate-600 text-sm leading-relaxed mb-4">
                Wenn Sie als Kunde über Ihre Funnels personenbezogene Daten Dritter
                (Leads) erheben, verarbeiten wir diese Daten in Ihrem Auftrag. Hierfür
                stellen wir einen Vertrag zur Auftragsverarbeitung nach Art. 28 DSGVO
                inklusive der Liste unserer Subunternehmer bereit:{" "}
                <Link href="/avv" className="text-purple-600 underline">
                  Auftragsverarbeitungsvertrag (AVV)
                </Link>
              </p>
            </section>

            {/* 11. Fehlermeldungen aus der Anwendung */}
            <section className="mb-8">
              <h2 className="text-xl font-semibold text-slate-800 mb-4">
                11. Fehlermeldungen aus der Anwendung
              </h2>
              <p className="text-slate-600 text-sm leading-relaxed mb-4">
                Im eingeloggten Bereich können Sie über den Melde-Knopf ein Problem
                melden. Die Nutzung ist freiwillig; ohne Meldung werden diese Daten
                nicht erhoben. Übermittelt werden: Ihre Beschreibung, ein automatisch
                erzeugtes Bild der Seite (Sie sehen es vorher und können es entfernen),
                optional ein von Ihnen angehängtes Bild, die aufgerufene Seite ohne
                Zugangsparameter, Browserkennung, Fenstergröße, die zuletzt im Browser
                protokollierten Fehlermeldungen sowie Ihre Kontodaten (E-Mail-Adresse
                und Tarif), damit wir antworten können.
              </p>
              <p className="text-slate-600 text-sm leading-relaxed mb-4">
                Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO (Bereitstellung und
                Instandhaltung der vertraglich geschuldeten Leistung), hilfsweise
                Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an der
                Fehlerbehebung). Die Meldung geht per E-Mail an unser Support-Postfach;
                das übernimmt unser E-Mail-Dienstleister (siehe{" "}
                <Link href="/avv" className="text-purple-600 underline">AVV</Link>).
                Ein beigefügtes Bild ist Teil dieser E-Mail.
              </p>
              <p className="text-slate-600 text-sm leading-relaxed mb-4">
                Damit Kontaktdaten Ihrer Leads nicht in einer Fehlermeldung landen,
                werden die entsprechenden Bereiche der Lead-Ansicht bei der Aufnahme
                automatisch unkenntlich gemacht. Bilder löschen wir spätestens nach
                90 Tagen, die Meldung selbst nach 12 Monaten; auf Anfrage auch früher.
              </p>
            </section>

            <section id="ki" className="mb-8 scroll-mt-24">
              <h2 className="text-xl font-semibold text-slate-800 mb-4">12. Optionale KI-Funnel-Erstellung</h2>
              <div className="text-slate-600 text-sm leading-relaxed space-y-4">
                <p>
                  Sie können im Kundenkonto einen eigenen API-Schlüssel für Anthropic (Claude API),
                  OpenAI (API) oder einen selbst gewählten kompatiblen Anbieter hinterlegen.
                  Die Nutzung ist optional. Trichterwerk leitet die von Ihnen ausgelösten Anfragen
                  über seinen Server an diesen Anbieter weiter. {aiTransferSummary}
                </p>
                <p>{aiTestSummary}</p>
                <p>
                  Der Anbieter erhält außerdem Modellangaben, Ihren API-Schlüssel zur Authentifizierung
                  und technische Verbindungsdaten unseres Servers. Der Funnel-Name und der
                  gespeicherte Lead-Bestand werden nicht automatisch Bestandteil der KI-Anfrage.
                  Eine automatische Bewertung oder Ablehnung von Bewerbern ist nicht Funktion
                  dieses Generators.
                </p>
                <p>
                  Der API-Schlüssel wird serverseitig verschlüsselt gespeichert und für Anfragen
                  entschlüsselt. Im Kundenkonto werden nur seine letzten vier Zeichen angezeigt.
                  Über „Entfernen“ löschen Sie die gespeicherte Verbindung. {aiStorageSummary}
                  Für gespeicherte Funnels und Sicherungen gelten die jeweiligen Lösch- und
                  Aufbewahrungsverfahren der Plattform.
                </p>
                <p>
                  Die Bereitstellung der angeforderten Funktion erfolgt auf Grundlage von
                  Art. 6 Abs. 1 lit. b DSGVO. Soweit Sie personenbezogene Daten Dritter eingeben,
                  sind zusätzlich Ihre Rechtsgrundlage, Weisung und die erforderlichen Vereinbarungen
                  zu beachten. Ein eigener API-Schlüssel ersetzt keine Prüfung der Rollen,
                  Verträge und Übermittlungsvoraussetzungen; Trichterwerk bleibt für seine
                  eigene Verarbeitung verantwortlich. {aiInputGuidance}
                </p>
                <p>
                  Verarbeitungsorte, Speicherung und weitere Nutzung beim KI-Anbieter hängen
                  vom gewählten Dienst, Modell, Konto und Vertrag ab. Verarbeitung außerhalb
                  des EWR ist möglich. Trichterwerk sagt weder ausschließliche EU-Verarbeitung
                  noch sofortige Löschung beim Anbieter zu. Für die direkte OpenAI-Anbindung
                  fordern wir keine Speicherung der Chat-Ausgabe an; dies schließt andere
                  Aufbewahrungen, etwa zur Missbrauchserkennung, nicht aus.
                </p>
                <p>
                  Anbieterinformationen: <a className="underline" href="https://developers.openai.com/api/docs/guides/your-data" target="_blank" rel="noopener noreferrer">OpenAI API-Datenverarbeitung</a>{" "}
                  und <a className="underline" href="https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data" target="_blank" rel="noopener noreferrer">Anthropic API-Speicherung</a>.
                  Bei eigenen Endpunkten gelten die Informationen des tatsächlich ausgewählten
                  Betreibers; API-Kompatibilität bedeutet keine Verarbeitung durch OpenAI.
                </p>
              </div>
            </section>

            <section id="server-fehler" className="mb-8 scroll-mt-24">
              <h2 className="text-xl font-semibold text-slate-800 mb-4">13. Optionale Server-Fehlerüberwachung</h2>
              <div className="text-slate-600 text-sm leading-relaxed space-y-4">
                <p>
                  Die Serveranwendung unterstützt eine gesondert konfigurierbare Fehlerüberwachung
                  mit Sentry (Functional Software, Inc.). Ohne diese Konfiguration erfolgt keine
                  Sentry-Meldung. Bei Aktivierung übermittelt die Anwendung ausschließlich feste
                  Fehlerkategorien für Serverfehler und unbehandelte Hintergrundfehler. Vor der
                  Übermittlung werden Fehlermeldungstexte, Stacktraces, Anfrageinhalte, Cookies,
                  Nutzerangaben und Verlaufsdaten aus dem Ereignis entfernt. Automatische
                  SDK-Integrationen, Performance-Tracing und Sentry-Logs sind deaktiviert.
                </p>
                <p>
                  Beim Dienst fallen zusätzlich technische Übermittlungsdaten an, etwa der
                  Empfangszeitpunkt und die IP-Adresse unseres Servers. Zweck ist die Erkennung
                  von Betriebsstörungen; soweit personenbezogene Daten betroffen sind, stützt
                  sich dies auf unser berechtigtes Interesse an einem zuverlässigen Betrieb
                  nach Art. 6 Abs. 1 lit. f DSGVO. Projektregion, Fristen und vertragliche
                  Übermittlungsgarantien sind vor einer Aktivierung festzulegen. Eine
                  ausschließlich europäische Verarbeitung wird dadurch nicht zugesagt.
                </p>
                <p>
                  Weitere Angaben: <a className="underline" href="https://sentry.io/privacy/" target="_blank" rel="noopener noreferrer">Sentry-Datenschutzhinweise</a>.
                  Diese technische Überwachung ist von den freiwillig abgesendeten
                  Supportmeldungen in Abschnitt 11 getrennt.
                </p>
              </div>
            </section>

            {/* 14. Ihre Rechte */}
            <section className="mb-8">
              <h2 className="text-xl font-semibold text-slate-800 mb-4">
                14. Ihre Rechte
              </h2>
              <p className="text-slate-600 text-sm leading-relaxed mb-4">
                Sie haben jederzeit das Recht:
              </p>
              <ul className="list-disc list-inside text-slate-600 text-sm space-y-2 ml-4">
                <li><strong>Auskunft</strong> über Ihre bei uns gespeicherten Daten zu erhalten (Art. 15 DSGVO)</li>
                <li><strong>Berichtigung</strong> unrichtiger Daten zu verlangen (Art. 16 DSGVO)</li>
                <li><strong>Löschung</strong> Ihrer Daten zu verlangen (Art. 17 DSGVO)</li>
                <li><strong>Einschränkung</strong> der Verarbeitung zu verlangen (Art. 18 DSGVO)</li>
                <li><strong>Datenübertragbarkeit</strong> zu verlangen (Art. 20 DSGVO)</li>
                <li><strong>Widerspruch</strong> gegen die Verarbeitung einzulegen (Art. 21 DSGVO)</li>
                <li>Sich bei einer <strong>Aufsichtsbehörde zu beschweren</strong> (Art. 77 DSGVO)</li>
              </ul>
            </section>

            {/* Footer */}
            <div className="mt-12 pt-8 border-t border-slate-200">
              <p className="text-sm text-slate-500 text-center">
                © {new Date().getFullYear()} SUPERBRAND.marketing · Alle Rechte vorbehalten
              </p>
            </div>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
