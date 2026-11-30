import { z } from "zod";

/**
 * Funnel-Übergabe: Ein Konto (z. B. eine Agentur) übergibt einem anderen Konto
 * eine unabhängige Kopie eines Funnels. Der Empfänger nimmt ausdrücklich an.
 * Übertragen werden nur Inhalt und Design, nie Leads, Statistiken,
 * Integrationen, Domains oder Rechtslinks.
 */

export const HANDOVER_VALID_DAYS = 30;
export const MAX_PENDING_HANDOVERS_PER_SENDER = 20;

export const createFunnelHandoverSchema = z.object({
  email: z.string().trim().email("Gültige E-Mail-Adresse erforderlich").max(254).transform((email) => email.toLowerCase()),
}).strict();

export type FunnelHandoverStatus = "pending" | "accepted" | "declined" | "revoked" | "expired";

/** Sicht des Absenders auf eine Übergabe eines seiner Funnels. */
export interface OutgoingFunnelHandover {
  id: number;
  recipientEmail: string;
  status: FunnelHandoverStatus;
  createdAt: string;
  respondedAt: string | null;
  expiresAt: string;
}

/** Sicht des Empfängers auf eine offene Übergabe an seine bestätigte Adresse. */
export interface IncomingFunnelHandover {
  id: number;
  funnelName: string;
  senderName: string;
  senderEmail: string;
  createdAt: string;
  expiresAt: string;
}

const UPLOAD_REF = /^\/uploads\/([A-Za-z0-9][A-Za-z0-9._-]{0,254})$/;

/** Dateiname, wenn der Wert ein Verweis auf eine hochgeladene Datei ist. */
export function uploadFilename(value: string): string | null {
  const match = UPLOAD_REF.exec(value);
  if (!match || match[1].includes("..")) return null;
  return match[1];
}

/** Alle hochgeladenen Dateien, auf die ein beliebiger JSON-Wert verweist. */
export function collectUploadFilenames(value: unknown, found = new Set<string>()): Set<string> {
  if (typeof value === "string") {
    const name = uploadFilename(value);
    if (name) found.add(name);
  } else if (Array.isArray(value)) {
    for (const item of value) collectUploadFilenames(item, found);
  } else if (value && typeof value === "object") {
    for (const item of Object.values(value)) collectUploadFilenames(item, found);
  }
  return found;
}

/** Ersetzt Datei-Verweise gemäß `renamed` (alt → neu); alles andere bleibt unverändert. */
export function rewriteUploadRefs<T>(value: T, renamed: ReadonlyMap<string, string>): T {
  const walk = (current: unknown): unknown => {
    if (typeof current === "string") {
      const name = uploadFilename(current);
      const next = name ? renamed.get(name) : undefined;
      return next ? `/uploads/${next}` : current;
    }
    if (Array.isArray(current)) return current.map(walk);
    if (current && typeof current === "object") {
      return Object.fromEntries(Object.entries(current).map(([key, item]) => [key, walk(item)]));
    }
    return current;
  };
  return walk(value) as T;
}

/**
 * Design ohne Bezug auf einen Markenstil des Absenders: `theme.source` verweist
 * auf eine Zeile in dessen Konto und darf nicht mitwandern.
 */
export function themeForRecipient<T extends Record<string, unknown>>(theme: T): Omit<T, "source"> {
  const { source: _source, ...rest } = theme;
  return rest;
}

export function handoverStatus(row: { status: string; expiresAt: Date }, now = new Date()): FunnelHandoverStatus {
  if (row.status === "pending" && row.expiresAt.getTime() <= now.getTime()) return "expired";
  if (row.status === "accepting") return "pending";
  return row.status as FunnelHandoverStatus;
}
