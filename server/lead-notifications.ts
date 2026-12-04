import type { AnswerSnapshot } from "@shared/schema";
import { ENTRY_WORDING } from "@shared/workspace-contract";
import { sendLeadNotificationEmail } from "./email";
import { newLeadRecipients } from "./workspaces";

const MAX_ROWS = 40;
const MAX_LABEL = 200;
const MAX_VALUE = 1000;

interface NotifiableLead {
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  company?: string | null;
  message?: string | null;
  answers?: Record<string, unknown> | null;
  answerSnapshot?: AnswerSnapshot | null;
}

function clip(value: string, max: number) {
  const trimmed = value.trim();
  return trimmed.length > max ? `${trimmed.slice(0, max - 1)}…` : trimmed;
}

function text(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map(text).filter(Boolean).join(", ");
  return "";
}

/**
 * Antworten für Benachrichtigungen: bevorzugt der beim Absenden festgehaltene
 * Pfad mit Beschriftungen, sonst die frei benannten Antworten älterer Funnels.
 * Kontaktfelder, die schon oben in der Mail stehen, werden nicht wiederholt.
 */
export function leadAnswerRows(lead: NotifiableLead): { label: string; value: string }[] {
  const shown = new Set([lead.name, lead.email, lead.phone, lead.company, lead.message]
    .filter((value): value is string => !!value?.trim()).map((value) => value.trim()));
  const source = lead.answerSnapshot?.fields?.length
    ? lead.answerSnapshot.fields.map((field) => ({ label: field.label || "Antwort", value: field.optionText || field.value }))
    : Object.entries(lead.answers ?? {}).map(([label, value]) => ({ label, value: text(value) }));
  const rows: { label: string; value: string }[] = [];
  for (const entry of source) {
    const value = entry.value.trim();
    if (!value || shown.has(value)) continue;
    rows.push({ label: clip(entry.label, MAX_LABEL), value: clip(value, MAX_VALUE) });
    if (rows.length === MAX_ROWS) break;
  }
  return rows;
}

/**
 * Benachrichtigt Betreiber und Kundenzugänge über eine neue Anfrage.
 * `locked`: Free-Plan über dem Monatslimit — dann verlässt nichts den Server.
 * Fehler einzelner Empfänger stoppen die übrigen Mails nicht.
 */
export async function notifyNewLead(input: {
  funnel: { id: number; name: string; userId: number };
  lead: NotifiableLead;
  owner: { email: string; leadNotificationsEnabled?: boolean | null } | null | undefined;
  locked: boolean;
}): Promise<void> {
  if (input.locked) return;
  const answers = leadAnswerRows(input.lead);
  const jobs: Promise<unknown>[] = [];
  if (input.owner?.email && input.owner.leadNotificationsEnabled !== false) {
    jobs.push(sendLeadNotificationEmail(input.owner.email, input.lead, input.funnel.name, { answers }));
  }
  let recipients: Awaited<ReturnType<typeof newLeadRecipients>> = [];
  try {
    recipients = await newLeadRecipients(input.funnel.id, input.funnel.userId);
  } catch (error) {
    console.error("[Lead] Empfänger im Kundenbereich nicht ermittelbar:", error instanceof Error ? error.name : "unknown");
  }
  const ownerEmail = input.owner?.email?.toLowerCase();
  for (const recipient of recipients) {
    // Wer Betreiber und zugleich eingeladen ist, bekommt nur eine Mail.
    if (recipient.email.toLowerCase() === ownerEmail) continue;
    const wording = ENTRY_WORDING[recipient.entryKind];
    jobs.push(sendLeadNotificationEmail(recipient.email, input.lead, input.funnel.name, {
      answers, noun: wording.singular, workspaceName: recipient.workspaceName,
      linkPath: `/workspaces/${recipient.workspaceId}`, linkLabel: `${wording.plural} im Kundenbereich ansehen`,
    }));
  }
  const results = await Promise.allSettled(jobs);
  if (results.some((result) => result.status === "rejected")) {
    console.error("[Lead] Mindestens eine Benachrichtigung ist fehlgeschlagen");
  }
}
