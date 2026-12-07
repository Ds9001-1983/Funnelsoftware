/**
 * Neuigkeiten für Kunden: speist die Zeile „Zuletzt aktualisiert am …“ auf der
 * Startseite und die öffentliche Seite /neuigkeiten.
 *
 * Pflege: Bei jedem Release mit einer für Kunden sichtbaren Verbesserung oben
 * einen Eintrag ergänzen (neueste zuerst). Reine Technik-, Betriebs- oder
 * Rechtstextänderungen gehören nicht hierher. Das Datum ist der Tag, an dem die
 * Änderung live ging (Format JJJJ-MM-TT). Nur ankündigen, was live ist.
 */
export interface ChangelogEntry {
  /** Tag der Veröffentlichung, JJJJ-MM-TT. */
  date: string;
  /** Kurzer Titel, erscheint auch in der Startseiten-Zeile hinter „Neu:“. */
  title: string;
  /** Ein bis zwei Sätze, was Kunden davon haben. */
  text: string;
}

export const changelog: readonly ChangelogEntry[] = [
  {
    date: "2026-12-07",
    title: "Neue Vorlagen für Kaminofen und Terrassendach",
    text: "Zwei Anfrage-Funnels für Ofenbauer und Terrassendach-Betriebe: mit den Fragen, die vor dem Rückruf zählen (zum Beispiel Schornstein, Raumgröße oder Breite der Terrasse), PLZ-Prüfung für dein Einzugsgebiet und dokumentiertem Rückrufwunsch.",
  },
  {
    date: "2026-12-04",
    title: "Terminbuchung übernimmt Name und E-Mail",
    text: "Steht dein Calendly- oder Cal.com-Kalender hinter dem Kontaktformular, füllt er Name und E-Mail auf Wunsch automatisch aus. UTM-Parameter der Funnel-Adresse landen mit in der Buchung.",
  },
  {
    date: "2026-12-04",
    title: "PLZ-Abfrage mit Einzugsgebiet und Vorlage für Handwerker",
    text: "Neuer Eingabetyp Postleitzahl: Du legst dein Einzugsgebiet mit PLZ-Anfängen oder Bereichen fest, Anfragen von außerhalb bekommen einen freundlichen Hinweis. Dazu gibt es die Vorlage Handwerk-Anfrage mit Leistung, PLZ, Zeitraum und Rückrufwunsch.",
  },
  {
    date: "2026-12-04",
    title: "Kundenbereiche melden neue Anfragen sofort",
    text: "Eingeladene Kunden erhalten bei jeder neuen Anfrage eine E-Mail mit allen Antworten und jeden Montag einen Wochenbericht. Antworten auf die Eingangsbestätigung können direkt an den Kunden gehen statt an die Agentur.",
  },
  {
    date: "2026-12-01",
    title: "Alle Daten exportieren und Funnels importieren",
    text: "Unter Einstellungen → Daten & Export lädst du dein ganzes Konto als ZIP herunter: Funnels, Leads als CSV, Bilder und Vorlagen in offenen Formaten. Funnels aus einem Export spielst du mit einem Klick wieder ein.",
  },
  {
    date: "2026-11-30",
    title: "Funnels an Kunden übergeben",
    text: "Agenturen übergeben einen fertig gebauten Funnel per E-Mail-Adresse an das Konto ihres Kunden. Der Kunde nimmt im Dashboard an und erhält eine eigene Kopie mit allen Bildern, ohne Leads und Integrationen.",
  },
  {
    date: "2026-11-30",
    title: "Startcheckliste im Dashboard",
    text: "Fünf Schritte vom ersten Funnel bis zur ersten Anfrage: Vorlage wählen, Inhalte anpassen, Funnel testen, veröffentlichen und die erste Anfrage ansehen. Die Checkliste zeigt für jeden Funnel einzeln, was noch fehlt.",
  },
  {
    date: "2026-11-26",
    title: "Bewerberboard per Tastatur und Mail-Vorschau",
    text: "Bewerbungen lassen sich jetzt auch per Tastatur zwischen den Spalten verschieben. Bewerbermails prüfst du vor dem Speichern mit Beispieldaten.",
  },
  {
    date: "2026-10-29",
    title: "Prüfung vor dem Veröffentlichen",
    text: "Bevor ein Funnel live geht, prüft Trichterwerk, ob Impressum und Datenschutzerklärung verlinkt sind.",
  },
  {
    date: "2026-10-28",
    title: "Aufbewahrungsfristen selbst festlegen",
    text: "Für Leads, Statistiken und gelöschte Funnels legst du eigene Fristen fest. Vor dem Aktivieren zeigt eine Vorschau, was betroffen wäre.",
  },
  {
    date: "2026-10-09",
    title: "Einwilligungen je Funnel",
    text: "Einwilligungen deiner Besucher gelten jetzt für jeden Funnel einzeln und lassen sich jederzeit widerrufen. Externe Videos und Kalender laden erst, wenn Besucher sie aktivieren.",
  },
  {
    date: "2026-10-01",
    title: "Eigene Seitenvorlagen, Mediathek und persönliche Ansprache",
    text: "Speichere eigene Seiten als Vorlage und verwalte deine Bilder in einer privaten Mediathek. Texte können Antworten des Besuchers und Kampagnenwerte aufgreifen.",
  },
  {
    date: "2026-09-30",
    title: "Markenstile und Besucherregeln",
    text: "Speichere Farben, Schriften, Abstände und Button-Stile als eigenen Markenstil und nutze ihn in jedem Funnel. Mit Besucherregeln (UND/ODER) führst du Besucher je nach Antwort auf unterschiedliche Seiten.",
  },
  {
    date: "2026-09-29",
    title: "Abschnitte, responsive Layouts und Versionen",
    text: "Seiten bestehen jetzt aus Abschnitten mit eigenem Layout für Handy, Tablet und Desktop. Änderungen landen zuerst im Entwurf, gespeicherte Versionen lassen sich wiederherstellen.",
  },
  {
    date: "2026-09-28",
    title: "Bewerbermails, Kanban-Boards und Kundenbereiche",
    text: "Bewerbungen landen auf einem Board mit eigenen Spalten. Bewerber erhalten auf Wunsch eine Eingangsbestätigung, ein Statuswechsel kann Einladung oder Absage auslösen. Agenturen geben ihren Kunden in getrennten Kundenbereichen Zugriff auf ausgewählte Boards.",
  },
  {
    date: "2026-09-08",
    title: "Problem direkt aus der App melden",
    text: "Ein Klick auf „Problem melden“ schickt uns Beschreibung und Screenshot. So können wir Fehler schneller beheben.",
  },
];

export const latestChangelogEntry: ChangelogEntry = changelog[0];

const DATE_FORMAT = new Intl.DateTimeFormat("de-DE", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** „2026-11-30“ → „30. November 2026“ (unabhängig von der Zeitzone des Geräts). */
export function formatChangelogDate(isoDate: string): string {
  return DATE_FORMAT.format(new Date(`${isoDate}T00:00:00Z`));
}
