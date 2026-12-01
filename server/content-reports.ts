import { randomInt } from "node:crypto";
import { and, desc, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { contentReports, domains, funnels, users } from "@shared/schema";
import {
  parseReportedUrl,
  type AdminContentReport, type ContentReportStatus,
} from "@shared/content-report";
import { db } from "./db";
import { storage } from "./storage";

export class ContentReportError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = "ContentReportError";
  }
}

/** Entschiedene Meldungen werden nach dieser Frist gelöscht. */
export const CONTENT_REPORT_RETENTION_DAYS = 365;
/** Kontaktdaten unbearbeiteter Meldungen werden nach dieser Frist entfernt. */
export const OPEN_REPORT_ANONYMIZE_DAYS = 730;
/** Höchstens so viele Eingangsbestätigungen je Adresse und Tag (Schutz vor Missbrauch). */
export const MAX_RECEIPTS_PER_EMAIL_PER_DAY = 3;
const DAY_MS = 24 * 60 * 60 * 1000;
// Ohne leicht verwechselbare Zeichen (0/O, 1/I/L).
const REFERENCE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function newReference(): string {
  let code = "";
  for (let i = 0; i < 8; i++) code += REFERENCE_ALPHABET[randomInt(REFERENCE_ALPHABET.length)];
  return `TW-${code}`;
}

/** Ordnet eine gemeldete Adresse einem gehosteten Funnel zu, sofern möglich. */
export async function resolveReportedFunnel(url: string): Promise<number | null> {
  const parsed = parseReportedUrl(url);
  if (!parsed) return null;
  if (parsed.kind === "platform") {
    const funnel = await storage.getFunnelBySlugOrUuid(parsed.identifier);
    return funnel?.id ?? null;
  }
  const [domain] = await db.select({ funnelId: domains.funnelId }).from(domains)
    .where(and(eq(domains.hostname, parsed.hostname), eq(domains.verified, true)));
  return domain?.funnelId ?? null;
}

export interface NewContentReport {
  url: string;
  category: string;
  explanation: string;
  name?: string;
  email?: string;
}

/** Nur Herkunft und Pfad speichern: Abfrageparameter tragen oft personenbezogene Daten. */
export function normalizeReportedUrl(raw: string): string {
  try {
    const url = new URL(raw);
    return `${url.origin}${url.pathname}`;
  } catch {
    return raw;
  }
}

/** Ob an diese Adresse heute noch eine Eingangsbestätigung gehen darf. */
export async function receiptAllowed(email: string): Promise<boolean> {
  const [{ recent }] = await db.select({ recent: sql<number>`count(*)::int` }).from(contentReports).where(and(
    eq(contentReports.reporterEmail, email), sql`${contentReports.createdAt} > now() - interval '24 hours'`,
  ));
  // Die gerade gespeicherte Meldung zählt mit.
  return recent <= MAX_RECEIPTS_PER_EMAIL_PER_DAY;
}

export async function createContentReport(input: NewContentReport) {
  input = { ...input, url: normalizeReportedUrl(input.url) };
  const funnelId = await resolveReportedFunnel(input.url);
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const [row] = await db.insert(contentReports).values({
        reference: newReference(),
        reportedUrl: input.url,
        funnelId,
        category: input.category,
        explanation: input.explanation,
        reporterName: input.name ?? null,
        reporterEmail: input.email ?? null,
      }).returning();
      return row;
    } catch (error) {
      if ((error as { code?: string }).code !== "23505") throw error;
    }
  }
  throw new ContentReportError(500, "Die Meldung konnte nicht gespeichert werden. Bitte versuche es erneut.");
}

function toAdmin(row: {
  report: typeof contentReports.$inferSelect;
  funnelName: string | null; funnelStatus: string | null; ownerEmail: string | null; funnelBlocked: Date | null;
}): AdminContentReport {
  const r = row.report;
  return {
    id: r.id,
    reference: r.reference,
    reportedUrl: r.reportedUrl,
    category: r.category,
    explanation: r.explanation,
    reporterName: r.reporterName,
    reporterEmail: r.reporterEmail,
    status: r.status as ContentReportStatus,
    decisionNote: r.decisionNote,
    decidedAt: r.decidedAt?.toISOString() ?? null,
    createdAt: r.createdAt.toISOString(),
    funnel: r.funnelId && row.funnelName !== null
      ? { id: r.funnelId, name: row.funnelName, status: row.funnelStatus ?? "draft", ownerEmail: row.ownerEmail ?? "", blocked: !!row.funnelBlocked }
      : null,
  };
}

function selectReports() {
  return db.select({
    report: contentReports,
    funnelName: funnels.name,
    funnelStatus: funnels.status,
    funnelBlocked: funnels.moderationBlockedAt,
    ownerEmail: users.email,
  }).from(contentReports)
    .leftJoin(funnels, and(eq(funnels.id, contentReports.funnelId), isNull(funnels.deletedAt)))
    .leftJoin(users, eq(users.id, funnels.userId));
}

export async function listContentReports(filter: "open" | "decided" | "all", limit = 50, offset = 0) {
  const where = filter === "open"
    ? inArray(contentReports.status, ["received", "in_review"])
    : filter === "decided" ? inArray(contentReports.status, ["removed", "rejected"]) : undefined;
  const rows = await selectReports().where(where).orderBy(desc(contentReports.createdAt)).limit(limit).offset(offset);
  const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(contentReports).where(where);
  return { reports: rows.map(toAdmin), total };
}

export interface Decision {
  status: "in_review" | "removed" | "rejected";
  decisionNote?: string;
}

/**
 * Hält die Entscheidung fest. „Gesperrt“ nimmt den Funnel offline und sperrt
 * ihn gegen erneutes Veröffentlichen; „Kein Verstoß“ hebt eine Sperre auf.
 * Dieselbe Entscheidung zweimal ist ein Fehler (keine doppelten Mails).
 */
export async function decideContentReport(id: number, decision: Decision) {
  return db.transaction(async (tx) => {
    const [current] = await tx.select().from(contentReports).where(eq(contentReports.id, id)).for("update");
    if (!current) throw new ContentReportError(404, "Meldung nicht gefunden");
    if (current.status === decision.status && decision.status !== "in_review") {
      throw new ContentReportError(409, "Die Meldung ist bereits so entschieden.");
    }
    let funnel: { id: number; name: string; ownerEmail: string } | null = null;
    let unpublished = false;
    if (current.funnelId) {
      const [row] = await tx.select({
        id: funnels.id, name: funnels.name, status: funnels.status, blocked: funnels.moderationBlockedAt, ownerEmail: users.email,
      }).from(funnels).innerJoin(users, eq(users.id, funnels.userId))
        .where(and(eq(funnels.id, current.funnelId), isNull(funnels.deletedAt))).for("update", { of: funnels });
      if (row) {
        funnel = { id: row.id, name: row.name, ownerEmail: row.ownerEmail };
        if (decision.status === "removed") {
          unpublished = row.status === "published";
          await tx.update(funnels).set({ status: row.status === "published" ? "draft" : row.status, moderationBlockedAt: new Date(), updatedAt: new Date() })
            .where(eq(funnels.id, row.id));
        } else if (decision.status === "rejected" && row.blocked) {
          await tx.update(funnels).set({ moderationBlockedAt: null, updatedAt: new Date() }).where(eq(funnels.id, row.id));
        }
      }
    }
    if (decision.status === "removed" && !funnel) {
      throw new ContentReportError(409, "Zu dieser Meldung gibt es keinen bei uns gehosteten Funnel. Wähle „Kein Verstoß“ oder prüfe die Adresse.");
    }
    const changed = current.status !== decision.status;
    const [updated] = await tx.update(contentReports).set({
      status: decision.status,
      decisionNote: decision.decisionNote ?? current.decisionNote,
      decidedAt: decision.status === "in_review" ? null : changed ? new Date() : current.decidedAt,
      // Neue Sperre: Kunde muss (erneut) informiert werden.
      ownerNotifiedAt: decision.status === "removed" && changed ? null : current.ownerNotifiedAt,
    }).where(eq(contentReports.id, id)).returning();
    return { report: updated, funnel, unpublished, changed };
  });
}

/** Sperren, deren Begründung den Kunden noch nicht erreicht hat (für erneuten Versand). */
export async function pendingOwnerNotices(now = new Date()) {
  return db.select({
    id: contentReports.id, reference: contentReports.reference, reportedUrl: contentReports.reportedUrl,
    category: contentReports.category, decisionNote: contentReports.decisionNote,
    funnelName: funnels.name, ownerEmail: users.email,
  }).from(contentReports)
    .innerJoin(funnels, eq(funnels.id, contentReports.funnelId))
    .innerJoin(users, eq(users.id, funnels.userId))
    .where(and(
      eq(contentReports.status, "removed"), isNull(contentReports.ownerNotifiedAt),
      sql`${contentReports.decidedAt} > ${new Date(now.getTime() - 30 * DAY_MS)}`,
    )).limit(20);
}

export async function markOwnerNotified(id: number): Promise<void> {
  await db.update(contentReports).set({ ownerNotifiedAt: new Date() }).where(eq(contentReports.id, id));
}

/** Datensparsamkeit: entschiedene Meldungen nach CONTENT_REPORT_RETENTION_DAYS löschen. */
export async function purgeContentReports(now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - CONTENT_REPORT_RETENTION_DAYS * DAY_MS);
  const deleted = await db.delete(contentReports).where(and(
    inArray(contentReports.status, ["removed", "rejected"]), lt(contentReports.decidedAt, cutoff),
  )).returning({ id: contentReports.id });
  // Unbearbeitete Meldungen bleiben (Pflicht zur Prüfung), aber ohne Kontaktdaten.
  await db.update(contentReports).set({ reporterName: null, reporterEmail: null }).where(and(
    inArray(contentReports.status, ["received", "in_review"]),
    lt(contentReports.createdAt, new Date(now.getTime() - OPEN_REPORT_ANONYMIZE_DAYS * DAY_MS)),
    sql`(${contentReports.reporterName} IS NOT NULL OR ${contentReports.reporterEmail} IS NOT NULL)`,
  ));
  return deleted.length;
}
