/**
 * Was ein API-Schlüssel darf: Funnels bauen, veröffentlichen und Kundenbereichen
 * zuordnen — mehr nicht. Ein Schlüssel ersetzt keine Anmeldung: Leads, Konto,
 * Abrechnung, Exporte, Admin-Bereich und das Löschen bleiben der Sitzung im
 * Browser vorbehalten. Pfade relativ zu /api, ohne Query-String.
 */

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

const ID = "[1-9]\\d*";
const RULES: Array<[Method, RegExp]> = [
  ["GET", /^\/auth\/user$/],
  // Funnels lesen, anlegen, bearbeiten, veröffentlichen (PATCH mit publish) und kopieren
  ["GET", /^\/funnels$/],
  ["GET", /^\/funnels\/check-slug$/],
  ["GET", /^\/funnels\/editor-capabilities$/],
  ["GET", new RegExp(`^/funnels/${ID}$`)],
  ["GET", new RegExp(`^/funnels/${ID}/revisions$`)],
  ["GET", new RegExp(`^/funnels/${ID}/metrics$`)],
  ["POST", /^\/funnels$/],
  ["PATCH", new RegExp(`^/funnels/${ID}$`)],
  ["POST", new RegExp(`^/funnels/${ID}/clone$`)],
  // Bilder für Funnels (Logo, Fotos)
  ["POST", /^\/uploads$/],
  // Kundenbereiche anlegen, Funnels zuordnen, Kunden einladen
  ["GET", /^\/workspaces$/],
  ["POST", /^\/workspaces$/],
  ["GET", new RegExp(`^/workspaces/${ID}$`)],
  ["PATCH", new RegExp(`^/workspaces/${ID}$`)],
  ["GET", new RegExp(`^/workspaces/${ID}/funnels$`)],
  ["PUT", new RegExp(`^/workspaces/${ID}/funnels$`)],
  ["GET", new RegExp(`^/workspaces/${ID}/members$`)],
  ["POST", new RegExp(`^/workspaces/${ID}/invitations$`)],
  // Board-Spalten und automatische Mails (Eingangsbestätigung)
  ["PUT", new RegExp(`^/recruiting/funnels/${ID}/pipeline$`)],
  ["GET", new RegExp(`^/recruiting/funnels/${ID}/rules$`)],
  ["PUT", new RegExp(`^/recruiting/funnels/${ID}/rules$`)],
];

export function isApiKeyRequestAllowed(method: string, path: string): boolean {
  const normalized = path.length > 1 ? path.replace(/\/+$/, "") : path;
  return RULES.some(([allowedMethod, pattern]) => allowedMethod === method.toUpperCase() && pattern.test(normalized));
}

/** Für die Anzeige in den Einstellungen. */
export const API_KEY_SCOPE_SUMMARY = [
  "Funnels lesen, anlegen, bearbeiten, kopieren und veröffentlichen",
  "Bilder hochladen",
  "Kundenbereiche anlegen, Funnels zuordnen und Kunden einladen",
  "Board-Spalten und automatische E-Mails einrichten",
];
export const API_KEY_EXCLUDED_SUMMARY = "Nicht möglich: Leads abrufen, Funnels löschen, Konto, Abrechnung, Exporte und Admin-Bereich.";

export const API_KEY_NAME_MAX = 60;
export const API_KEYS_PER_USER = 10;
