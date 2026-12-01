import { z } from "zod";

/**
 * Meldeweg für rechtswidrige Inhalte in veröffentlichten Kunden-Funnels
 * (Hostingdienst, Art. 16/17 DSA). Jede Person kann ohne Konto melden.
 */

export const CONTENT_REPORT_CATEGORIES = [
  { value: "schutzrechte", label: "Urheber-, Marken- oder andere Schutzrechte" },
  { value: "persoenlichkeitsrecht", label: "Beleidigung, Persönlichkeitsrechte oder falsche Tatsachen" },
  { value: "betrug", label: "Betrug, Phishing oder Schadsoftware" },
  { value: "datenschutz", label: "Unzulässige Verarbeitung personenbezogener Daten" },
  { value: "strafbar", label: "Hass, Gewalt, Jugendgefährdung oder andere strafbare Inhalte" },
  { value: "kindesmissbrauch", label: "Darstellung sexuellen Missbrauchs von Kindern" },
  { value: "sonstiges", label: "Sonstiger rechtswidriger Inhalt" },
] as const;

export type ContentReportCategory = (typeof CONTENT_REPORT_CATEGORIES)[number]["value"];
const categoryValues = CONTENT_REPORT_CATEGORIES.map((c) => c.value) as [ContentReportCategory, ...ContentReportCategory[]];

export function categoryLabel(value: string): string {
  return CONTENT_REPORT_CATEGORIES.find((c) => c.value === value)?.label ?? "Sonstiger rechtswidriger Inhalt";
}

/** Bei Meldungen zu Kindesmissbrauch sind Name und E-Mail freiwillig (Art. 16 Abs. 2 lit. c DSA). */
export const ANONYMOUS_ALLOWED: ReadonlySet<string> = new Set(["kindesmissbrauch"]);

const optionalText = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : undefined));

export const createContentReportSchema = z.object({
  url: z.string().trim().url("Bitte gib die vollständige Adresse (URL) des Inhalts an.").max(2000)
    .refine((v) => /^https?:\/\//i.test(v), "Die Adresse muss mit http:// oder https:// beginnen."),
  category: z.enum(categoryValues, { errorMap: () => ({ message: "Bitte wähle eine Kategorie." }) }),
  explanation: z.string().trim().min(30, "Bitte begründe die Meldung mit mindestens 30 Zeichen.").max(5000),
  name: optionalText(200),
  email: z.string().trim().max(254).optional().transform((v) => (v ? v.toLowerCase() : undefined))
    .refine((v) => !v || z.string().email().safeParse(v).success, "Bitte gib eine gültige E-Mail-Adresse an."),
  goodFaith: z.literal(true, { errorMap: () => ({ message: "Bitte bestätige, dass deine Angaben richtig und vollständig sind." }) }),
  /** Honigtopf gegen Bots: muss leer bleiben. */
  website: z.string().max(0).optional(),
}).strict().superRefine((data, ctx) => {
  if (ANONYMOUS_ALLOWED.has(data.category)) return;
  if (!data.name) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["name"], message: "Bitte gib deinen Namen an." });
  if (!data.email) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["email"], message: "Bitte gib deine E-Mail-Adresse an." });
});

export type CreateContentReportInput = z.input<typeof createContentReportSchema>;

export const CONTENT_REPORT_STATUSES = ["received", "in_review", "removed", "rejected"] as const;
export type ContentReportStatus = (typeof CONTENT_REPORT_STATUSES)[number];

export const CONTENT_REPORT_STATUS_LABEL: Record<ContentReportStatus, string> = {
  received: "Eingegangen",
  in_review: "In Prüfung",
  removed: "Gesperrt",
  rejected: "Kein Verstoß",
};

export const decideContentReportSchema = z.object({
  status: z.enum(["in_review", "removed", "rejected"]),
  /** Begründung; geht an meldende Person und bei Sperrung an den Kunden. */
  decisionNote: z.string().trim().max(5000).optional().transform((v) => v || undefined),
  unpublishFunnel: z.boolean().default(false),
  notifyReporter: z.boolean().default(true),
  notifyOwner: z.boolean().default(true),
}).strict().superRefine((data, ctx) => {
  if (data.status !== "in_review" && (!data.decisionNote || data.decisionNote.length < 20)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["decisionNote"], message: "Bitte begründe die Entscheidung (mindestens 20 Zeichen)." });
  }
  if (data.unpublishFunnel && data.status !== "removed") {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["unpublishFunnel"], message: "Offline nehmen nur bei der Entscheidung „Gesperrt“." });
  }
});

export interface AdminContentReport {
  id: number;
  reference: string;
  reportedUrl: string;
  category: string;
  explanation: string;
  reporterName: string | null;
  reporterEmail: string | null;
  status: ContentReportStatus;
  decisionNote: string | null;
  decidedAt: string | null;
  createdAt: string;
  funnel: { id: number; name: string; status: string; ownerEmail: string } | null;
}

/** Plattform-Hosts, unter denen Funnels als /f/<slug|uuid> erreichbar sind. */
export const PLATFORM_HOSTS: ReadonlySet<string> = new Set(["trichterwerk.de", "www.trichterwerk.de", "app.trichterwerk.de"]);

/**
 * Zerlegt eine gemeldete Adresse: Plattform-Funnel (/f/<kennung>) oder eigene
 * Kundendomain (Host). Liefert null bei ungültiger Adresse.
 */
export function parseReportedUrl(raw: string): { kind: "platform"; identifier: string } | { kind: "domain"; hostname: string } | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  const match = /^\/f\/([A-Za-z0-9_-]{1,200})\/?$/.exec(url.pathname);
  if (PLATFORM_HOSTS.has(host) || host === "localhost" || host === "127.0.0.1") {
    return match ? { kind: "platform", identifier: match[1] } : null;
  }
  return { kind: "domain", hostname: host };
}
