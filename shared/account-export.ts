import { z } from "zod";

/**
 * Kontoexport für den Anbieterwechsel (Data Act, Kapitel VI) und als
 * Sicherung: ein ZIP mit offenen Formaten (JSON, CSV, Originaldateien).
 * Der Import spielt die Funnels samt Medien als Entwürfe wieder ein.
 */
export const EXPORT_FORMAT = "trichterwerk-export";
export const EXPORT_VERSION = 1;

export const exportManifestSchema = z.object({
  format: z.literal(EXPORT_FORMAT),
  version: z.literal(EXPORT_VERSION),
  exportedAt: z.string(),
}).passthrough();

export interface ImportResult {
  funnels: number;
  media: number;
  skipped: string[];
}

/** Grenzen für den Import (Schutz vor überdimensionierten oder manipulierten Archiven). */
export const IMPORT_LIMITS = {
  zipBytes: 100 * 1024 * 1024,
  funnels: 50,
  mediaFiles: 500,
  jsonBytes: 5 * 1024 * 1024,
} as const;

export const IMPORT_IMAGE_EXTENSIONS: ReadonlySet<string> = new Set([".webp", ".png", ".jpg", ".jpeg", ".gif"]);
export const IMPORT_AUDIO_EXTENSIONS: ReadonlySet<string> = new Set([".mp3", ".wav", ".ogg", ".webm"]);

/** Dateiname für Pfade im ZIP: nur ASCII, keine Pfadtrenner. */
export function safeName(value: string, fallback = "eintrag"): string {
  const ascii = value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ß/g, "ss")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 60);
  return ascii || fallback;
}

/**
 * CSV-Feld nach RFC 4180, mit Schutz vor Formel-Einschleusung: Werte, die eine
 * Tabellenkalkulation als Formel lesen würde, bekommen ein vorangestelltes '.
 */
export function csvField(value: unknown): string {
  if (value === null || value === undefined) return "";
  let text = typeof value === "string" ? value : typeof value === "object" ? JSON.stringify(value) : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[";\n\r,]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function csvRow(values: unknown[]): string {
  return values.map(csvField).join(";");
}

export const LEAD_CSV_HEADER = [
  "id", "erstellt_am", "funnel", "name", "email", "telefon", "firma", "nachricht",
  "status", "quelle", "marketing_einwilligung", "eingeschraenkt", "antworten",
];

export const EXPORT_README = `Trichterwerk – Export deines Kontos
====================================

Dieses Archiv enthält deine Daten in offenen Formaten. Du kannst sie in anderen
Programmen weiterverwenden oder mit „Einstellungen → Daten & Export → Funnels
importieren“ wieder in ein Trichterwerk-Konto einspielen.

Inhalt
------
manifest.json         Formatkennung, Zeitpunkt, Anzahl der Einträge
funnels/*.json        je Funnel: Seiten, Elemente, Design, A/B-Tests, Einstellungen,
                      verbundene Domains und Recruiting-Konfiguration
leads/leads.json      alle Leads mit Antworten (UTF-8, JSON)
leads/*.csv           Leads je Funnel als CSV (Trennzeichen Semikolon, UTF-8)
media/<datei>         deine hochgeladenen Bilder und Audiodateien im Original
media/media.json      Name, Ordner, Größe und Maße der Medien
bibliothek/*.json     Markenstile und eigene Seitenvorlagen

Nicht enthalten
---------------
Passwörter, API-Schlüssel, Webhook-Geheimnisse und Zugangstoken (z. B. Meta CAPI).
Diese hinterlegst du beim neuen Anbieter neu.

Hinweise
--------
- Verweise auf Bilder in den Funnels haben die Form /uploads/<datei>. Die Datei
  liegt im Ordner media/ unter demselben Namen.
- Im Free-Plan sind Kontaktdaten über dem Monatslimit wie in der Anwendung
  ausgeblendet (Spalte „eingeschraenkt“). Mit Pro sind sie vollständig enthalten.
- Das Archiv enthält personenbezogene Daten deiner Leads. Bewahre es sicher auf.
`;
