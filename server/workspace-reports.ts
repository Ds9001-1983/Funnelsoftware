import { and, count, eq, gte, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { analyticsEvents, funnels, leads, users, workspaceFunnels, workspaceMembers, workspaces } from "@shared/schema";
import { ENTRY_WORDING } from "@shared/workspace-contract";
import { db } from "./db";
import { getUserPlan } from "./auth";
import { committedAccountKeys } from "./erasure-journal";
import { sendWorkspaceWeeklyReportEmail } from "./email";
import { storage } from "./storage";
import { entryKindOf } from "./workspaces";

const TIME_ZONE = "Europe/Berlin";
const DAY_MS = 24 * 60 * 60 * 1000;
/** Versand frühestens montags um 7 Uhr deutscher Zeit. */
export const REPORT_SEND_HOUR = 7;
/** Ab diesem Alter gilt eine neue Anfrage im Bericht als liegen geblieben. */
export const STALE_AFTER_MS = 2 * DAY_MS;

interface ZonedParts { year: number; month: number; day: number; hour: number; minute: number; second: number; weekday: number }

const formatter = new Intl.DateTimeFormat("en-US", {
  timeZone: TIME_ZONE, hourCycle: "h23", weekday: "short",
  year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
});
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function zoned(date: Date): ZonedParts {
  const parts = Object.fromEntries(formatter.formatToParts(date).map((part) => [part.type, part.value]));
  return {
    year: Number(parts.year), month: Number(parts.month), day: Number(parts.day),
    hour: Number(parts.hour), minute: Number(parts.minute), second: Number(parts.second),
    weekday: WEEKDAYS.indexOf(parts.weekday) + 1,
  };
}

/** UTC-Zeitpunkt für eine Uhrzeit in Berlin (Mitternacht liegt nie in einer Zeitumstellung). */
function berlinTime(year: number, month: number, day: number, hour = 0): Date {
  const guess = Date.UTC(year, month - 1, day, hour);
  const parts = zoned(new Date(guess));
  const offset = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) - guess;
  return new Date(guess - offset);
}

/** ISO-Kalenderwoche als Schlüssel, z. B. "2026-W48". */
export function isoWeekKey(year: number, month: number, day: number): string {
  const date = new Date(Date.UTC(year, month - 1, day));
  const weekday = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - weekday);
  const weekYear = date.getUTCFullYear();
  const week = Math.ceil(((date.getTime() - Date.UTC(weekYear, 0, 1)) / DAY_MS + 1) / 7);
  return `${weekYear}-W${String(week).padStart(2, "0")}`;
}

export interface ReportWeek {
  /** Montag 0 Uhr Berlin der berichteten Woche. */
  start: Date;
  /** Montag 0 Uhr Berlin der laufenden Woche (exklusiv). */
  end: Date;
  /** Vorwoche zum Vergleich. */
  previousStart: Date;
  key: string;
  /** Darf der Bericht jetzt schon raus? */
  due: boolean;
}

/** Die zuletzt abgeschlossene Kalenderwoche (Mo–So) in deutscher Zeit. */
export function lastCompletedWeek(now: Date): ReportWeek {
  const today = zoned(now);
  const mondayUtc = new Date(Date.UTC(today.year, today.month - 1, today.day - (today.weekday - 1)));
  const at = (offsetDays: number, hour = 0) => {
    const day = new Date(mondayUtc.getTime() + offsetDays * DAY_MS);
    return berlinTime(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), hour);
  };
  const start = at(-7);
  const reported = new Date(mondayUtc.getTime() - 7 * DAY_MS);
  return {
    start, end: at(0), previousStart: at(-14),
    key: isoWeekKey(reported.getUTCFullYear(), reported.getUTCMonth() + 1, reported.getUTCDate()),
    due: now.getTime() >= at(0, REPORT_SEND_HOUR).getTime(),
  };
}

export interface WorkspaceWeeklyReport {
  workspaceId: number;
  workspaceName: string;
  entryKind: ReturnType<typeof entryKindOf>;
  week: { start: Date; end: Date; key: string };
  total: number;
  previousTotal: number;
  visits: number;
  open: number;
  stale: number;
  funnels: { id: number; name: string; leads: number; visits: number }[];
}

/** Kennzahlen eines Kundenbereichs, ohne personenbezogene Daten. */
export async function buildWorkspaceWeeklyReport(workspaceId: number, week: ReportWeek, now: Date): Promise<WorkspaceWeeklyReport | null> {
  const [workspace] = await db.select().from(workspaces).where(eq(workspaces.id, workspaceId));
  if (!workspace) return null;
  const assigned = await db.select({ id: funnels.id, name: funnels.name }).from(workspaceFunnels)
    .innerJoin(funnels, eq(funnels.id, workspaceFunnels.funnelId))
    .where(and(eq(workspaceFunnels.workspaceId, workspaceId), eq(funnels.userId, workspace.ownerId), isNull(funnels.deletedAt)))
    .orderBy(funnels.name);
  if (!assigned.length) return null;
  const ids = assigned.map((funnel) => funnel.id);
  const owned = and(inArray(leads.funnelId, ids), eq(leads.userId, workspace.ownerId));
  const perFunnel = await db.select({ funnelId: leads.funnelId, value: count() }).from(leads)
    .where(and(owned, gte(leads.createdAt, week.start), lt(leads.createdAt, week.end))).groupBy(leads.funnelId);
  const visitRows = await db.select({ funnelId: analyticsEvents.funnelId, value: count() }).from(analyticsEvents)
    .where(and(inArray(analyticsEvents.funnelId, ids), eq(analyticsEvents.eventType, "view"),
      gte(analyticsEvents.timestamp, week.start), lt(analyticsEvents.timestamp, week.end)))
    .groupBy(analyticsEvents.funnelId);
  const [previous] = await db.select({ value: count() }).from(leads)
    .where(and(owned, gte(leads.createdAt, week.previousStart), lt(leads.createdAt, week.start)));
  // Die erste Spalte jedes Boards heißt technisch immer "new".
  const isOpen = or(eq(leads.stageId, "new"), and(isNull(leads.stageId), eq(leads.status, "new")));
  const [open] = await db.select({ value: count() }).from(leads).where(and(owned, isOpen));
  const [stale] = await db.select({ value: count() }).from(leads)
    .where(and(owned, isOpen, lt(leads.createdAt, new Date(now.getTime() - STALE_AFTER_MS))));
  const leadsBy = new Map(perFunnel.map((row) => [row.funnelId, row.value]));
  const visitsBy = new Map(visitRows.map((row) => [row.funnelId, row.value]));
  const rows = assigned.map((funnel) => ({ ...funnel, leads: leadsBy.get(funnel.id) ?? 0, visits: visitsBy.get(funnel.id) ?? 0 }));
  return {
    workspaceId, workspaceName: workspace.name, entryKind: entryKindOf(workspace),
    week: { start: week.start, end: week.end, key: week.key },
    total: rows.reduce((sum, row) => sum + row.leads, 0),
    previousTotal: previous?.value ?? 0,
    visits: rows.reduce((sum, row) => sum + row.visits, 0),
    open: open?.value ?? 0, stale: stale?.value ?? 0, funnels: rows,
  };
}

interface Recipient { userId: number; email: string }

/** Empfänger: Betreiber (falls nicht abbestellt) und Kundenzugänge mit aktivem Wochenbericht. */
async function reportRecipients(workspace: typeof workspaces.$inferSelect, owner: Recipient): Promise<Recipient[]> {
  const members = await db.select({ userId: users.id, email: users.email, erasureKey: users.erasureKey })
    .from(workspaceMembers).innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(and(
      eq(workspaceMembers.workspaceId, workspace.id), eq(workspaceMembers.role, "client"),
      isNotNull(workspaceMembers.acceptedAt), eq(workspaceMembers.weeklyReport, true),
      isNull(users.deletedAt), isNotNull(users.emailVerifiedAt),
    ));
  const pending = await committedAccountKeys();
  const recipients = members.filter((member) => !pending.has(member.erasureKey))
    .map((member) => ({ userId: member.userId, email: member.email }));
  if (workspace.ownerWeeklyReport && !recipients.some((recipient) => recipient.userId === owner.userId)) recipients.unshift(owner);
  return recipients;
}

/**
 * Wochenbericht je Kundenbereich: einmal pro Empfänger und Kalenderwoche
 * (email_log-Dedupe), daher auch bei verpassten Ticks oder mehreren Instanzen sicher.
 */
export async function runWorkspaceWeeklyReportJob(now: Date = new Date()): Promise<number> {
  const week = lastCompletedWeek(now);
  if (!week.due) return 0;
  const rows = await db.select({
    workspace: workspaces,
    owner: {
      id: users.id, email: users.email, erasureKey: users.erasureKey, deletedAt: users.deletedAt,
      emailVerifiedAt: users.emailVerifiedAt, isAdmin: users.isAdmin, isPro: users.isPro, trialEndsAt: users.trialEndsAt,
    },
  }).from(workspaces).innerJoin(users, eq(users.id, workspaces.ownerId))
    .where(and(isNull(users.deletedAt), sql`EXISTS (SELECT 1 FROM ${workspaceFunnels} WHERE ${workspaceFunnels.workspaceId} = ${workspaces.id})`));
  const pending = await committedAccountKeys();
  let sent = 0;
  for (const { workspace, owner } of rows) {
    try {
      // Pausierte Bereiche (Betreiber im Free-Plan) erhalten keinen Bericht.
      if (pending.has(owner.erasureKey) || getUserPlan(owner) === "free") continue;
      const ownerRecipient = owner.emailVerifiedAt ? { userId: owner.id, email: owner.email } : null;
      const recipients = ownerRecipient
        ? await reportRecipients(workspace, ownerRecipient)
        : (await reportRecipients({ ...workspace, ownerWeeklyReport: false }, { userId: owner.id, email: owner.email }));
      if (!recipients.length) continue;
      const report = await buildWorkspaceWeeklyReport(workspace.id, week, now);
      if (!report) continue;
      for (const recipient of recipients) {
        if (!(await storage.tryLogEmail(recipient.userId, `workspace_weekly_report:${workspace.id}`, week.key))) continue;
        const wording = ENTRY_WORDING[report.entryKind];
        await sendWorkspaceWeeklyReportEmail(recipient.email, { ...report, wording });
        sent++;
      }
    } catch (error) {
      console.error(`[scheduler] Wochenbericht für Kundenbereich ${workspace.id} fehlgeschlagen:`, error instanceof Error ? error.name : "unknown");
    }
  }
  return sent;
}
