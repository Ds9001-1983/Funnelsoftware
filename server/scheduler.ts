/**
 * In-Process-Scheduler für wiederkehrende Hintergrund-Jobs (stündlicher Tick).
 *
 * Bewusst setInterval statt node-cron: keine neue Dependency, stündliche
 * Granularität reicht, und die Jobs sind idempotent — Zustandsänderungen über
 * WHERE-Bedingungen, Mails über das email_log-Dedupe (storage.tryLogEmail,
 * Unique-Index, INSERT-first). Damit richten auch mehrere parallel laufende
 * Instanzen (reusePort auf Linux) keinen Schaden an.
 *
 * DISABLE_SCHEDULER=1 schaltet ihn ab (Playwright-E2E, Zweitinstanzen).
 */

import { accountErasurePending } from "./erasure-journal";
import { purgeFunnelHandovers } from "./funnel-handovers";
import { runWorkspaceWeeklyReportJob } from "./workspace-reports";
import { markOwnerNotified, pendingOwnerNotices, purgeContentReports } from "./content-reports";
import { sendContentRemovalNotice } from "./email";
import { categoryLabel } from "@shared/content-report";
import { removeSupportFile } from "./account-files";
import { storage } from "./storage";
import { purgeMarketingConsentProofs } from "./marketing-consent";
import { FREE_MAX_PUBLISHED_FUNNELS } from "@shared/schema";
import {
  sendFreeDowngradeEmail,
  sendTrialEndingSoonEmail,
} from "./email";

const TICK_INTERVAL_MS = 60 * 60 * 1000; // stündlich
const DAY_MS = 24 * 60 * 60 * 1000;

/** Keine Downgrade-Mail an Uralt-Accounts (Trial > 60 Tage vorbei). */
const DOWNGRADE_MAIL_CUTOFF_MS = 60 * DAY_MS;

/**
 * Free-Normalisierung: Nutzer mit abgelaufenem Trial und ohne Abo werden auf
 * subscriptionStatus "free" gesetzt; überzählige veröffentlichte Funnels
 * gehen auf "draft" (der zuletzt aktualisierte bleibt live). Self-healing —
 * der Erst-Lauf räumt auch Alt-Accounts mit Status expired/cancelled auf.
 */
export async function runFreeDowngradeJob(): Promise<void> {
  const candidates = await storage.getUsersForFreeDowngrade();
  for (const user of candidates) {
    try {
      if (await accountErasurePending(user)) continue;
      const demoted = await storage.demoteExtraPublishedFunnels(
        user.id,
        FREE_MAX_PUBLISHED_FUNNELS,
      );
      if (demoted.length > 0) {
        console.log(
          `[scheduler] Free-Downgrade User ${user.id}: ${demoted.length} Funnel(s) auf Entwurf gesetzt (${demoted.map((d) => `#${d.id} ${d.name}`).join(", ")})`,
        );
      }

      // Downgrade-Mail VOR markUserFree: Wirft tryLogEmail (z. B. email_log
      // fehlt nach falscher Deploy-Reihenfolge), bleibt der Nutzer im
      // Kandidaten-Set und der nächste Tick versucht Mail + Status erneut —
      // demoteExtraPublishedFunnels ist idempotent, das Dedupe verhindert
      // Doppelversand. Cutoff nur für Uralt-Accounts, die NIE gezahlt haben:
      // Ex-Abonnenten (subscriptionStartedAt gesetzt) bekommen die Mail immer,
      // auch wenn ihr Trial Monate zurückliegt.
      const trialEndedAgo = user.trialEndsAt
        ? Date.now() - new Date(user.trialEndsAt).getTime()
        : Infinity;
      const wasPayingCustomer = !!user.subscriptionStartedAt;
      if (wasPayingCustomer || trialEndedAgo < DOWNGRADE_MAIL_CUTOFF_MS) {
        if (await storage.tryLogEmail(user.id, "free_downgrade")) {
          const funnels = await storage.getFunnels(user.id);
          const kept = funnels.find((f) => f.status === "published");
          sendFreeDowngradeEmail(
            user.email,
            user.displayName,
            kept?.name ?? null,
            demoted.length,
          ).catch((err) => console.error("[scheduler] Downgrade-Mail fehlgeschlagen:", err));
        }
      }

      // Zuletzt den Status materialisieren — danach fällt der Nutzer aus dem
      // Kandidaten-Set, alles davor muss also erledigt (oder geworfen) sein.
      await storage.markUserFree(user.id);
    } catch (error) {
      // Ein fehlgeschlagener Nutzer darf den Rest des Laufs nicht stoppen.
      console.error(`[scheduler] Free-Downgrade für User ${user.id} fehlgeschlagen:`, error);
    }
  }
}

/**
 * "Trial endet in 3 Tagen"-Mail: Fenster [now+2d, now+3d) statt Punktabfrage —
 * robust gegen verpasste Ticks; das email_log verhindert Doppelversand, wenn
 * ein Nutzer in mehreren Ticks im Fenster liegt.
 */
export async function runTrialEndingJob(): Promise<void> {
  const from = new Date(Date.now() + 2 * DAY_MS);
  const to = new Date(Date.now() + 3 * DAY_MS);
  const candidates = await storage.getUsersForTrialEndingMail(from, to);
  for (const user of candidates) {
    try {
      if (await accountErasurePending(user)) continue;
      if (await storage.tryLogEmail(user.id, "trial_ending_3d")) {
        const daysLeft = Math.max(
          1,
          Math.ceil((new Date(user.trialEndsAt as Date).getTime() - Date.now()) / DAY_MS),
        );
        await sendTrialEndingSoonEmail(user.email, user.displayName, daysLeft);
      }
    } catch (error) {
      console.error(`[scheduler] Trial-Ende-Mail für User ${user.id} fehlgeschlagen:`, error);
    }
  }
}

/** Bilder einer Fehlermeldung leben 90 Tage, der Datensatz 12 Monate. */
export const BUG_FILE_RETENTION_MS = 90 * DAY_MS;
export const BUG_REPORT_RETENTION_MS = 365 * DAY_MS;

/**
 * Aufbewahrung der Fehlermeldungen. Screenshots können Kontaktdaten der Leads
 * unserer Kunden zeigen, deshalb fliegen die Bilder deutlich früher als der
 * Text. Erst Bilder löschen, dann Pfade leeren — bricht der Lauf dazwischen ab,
 * zeigt der Admin-Bereich ein fehlendes Bild an (404), statt dass eine Datei
 * unbemerkt liegen bleibt.
 */
export async function runBugReportRetentionJob(now: Date = new Date()): Promise<void> {
  const fileCutoff = new Date(now.getTime() - BUG_FILE_RETENTION_MS);
  const withFiles = await storage.getBugReportsWithFilesBefore(fileCutoff);
  const cleared: number[] = [];
  for (const report of withFiles) {
    const names = [report.screenshotPath, report.attachmentPath].filter(
      (name): name is string => !!name,
    );
    try {
      await Promise.all(names.map(removeSupportFile));
      cleared.push(report.id);
    } catch {
      console.error(`[scheduler] Dateien der Fehlermeldung ${report.id} bleiben zur erneuten Bereinigung vorgemerkt`);
    }
  }
  await storage.clearBugReportFiles(cleared);

  const rowCutoff = new Date(now.getTime() - BUG_REPORT_RETENTION_MS);
  const deleted = await storage.deleteBugReportsBefore(rowCutoff);

  if (cleared.length || deleted) {
    console.log(`[scheduler] Fehlermeldungen: ${cleared.length} Bilder gelöscht, ${deleted} Meldungen entfernt`);
  }
}

/** Ein Tick = alle Jobs, jeder für sich gefangen. Exportiert für Tests. */
export async function tick(): Promise<void> {
  const jobs: Array<[string, () => Promise<void>]> = [
    ["Free-Downgrade", runFreeDowngradeJob],
    ["Trial-Ende-Mail", runTrialEndingJob],
    // Keine Rückgewinnungswerbung: Ein gesondertes E-Mail-Opt-in samt
    // Abmeldung ist noch nicht vorhanden. Cookie-Consent genügt dafür nicht.
    ["Fehlermeldungs-Aufbewahrung", () => runBugReportRetentionJob()],
    ["Einwilligungs-Aufbewahrung", () => purgeMarketingConsentProofs()],
    ["Sperr-Begründungen nachsenden", async () => {
      // Art. 17 DSA: gescheiterte Begründungen an Kunden erneut zustellen.
      for (const notice of await pendingOwnerNotices()) {
        const sent = await sendContentRemovalNotice(notice.ownerEmail, {
          reference: notice.reference, funnelName: notice.funnelName, url: notice.reportedUrl,
          categoryLabel: categoryLabel(notice.category), reason: notice.decisionNote ?? "",
        }).catch(() => false);
        if (sent) await markOwnerNotified(notice.id);
      }
    }],
    ["Meldungs-Aufbewahrung", async () => {
      const deleted = await purgeContentReports();
      if (deleted) console.log(`[scheduler] Inhaltsmeldungen: ${deleted} entschiedene Meldungen gelöscht`);
    }],
    ["Wochenbericht Kundenbereiche", async () => {
      const sent = await runWorkspaceWeeklyReportJob();
      if (sent) console.log(`[scheduler] Wochenberichte: ${sent} Mails versendet`);
    }],
    ["Übergabe-Aufbewahrung", async () => {
      const deleted = await purgeFunnelHandovers();
      if (deleted) console.log(`[scheduler] Funnel-Übergaben: ${deleted} alte Einträge gelöscht`);
    }],
  ];
  for (const [name, job] of jobs) {
    try {
      await job();
    } catch (error) {
      console.error(`[scheduler] ${name}-Job fehlgeschlagen:`, error);
    }
  }
}

export function startScheduler(): void {
  if (process.env.DISABLE_SCHEDULER) {
    console.log("[scheduler] deaktiviert (DISABLE_SCHEDULER)");
    return;
  }
  // Erst-Tick direkt beim Start (normalisiert Bestandsnutzer nach Deploy),
  // danach stündlich. unref(): der Timer hält den Prozess nicht am Leben.
  void tick();
  setInterval(() => void tick(), TICK_INTERVAL_MS).unref();
  console.log("[scheduler] gestartet (Tick stündlich)");
}
