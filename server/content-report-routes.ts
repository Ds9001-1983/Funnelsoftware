import type { Express, Request, Response } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { categoryLabel, createContentReportSchema, decideContentReportSchema } from "@shared/content-report";
import { isAdmin, isAuthenticated } from "./auth";
import { sendContentRemovalNotice, sendContentReportDecision, sendContentReportNotification, sendContentReportReceipt } from "./email";
import {
  ContentReportError, createContentReport, decideContentReport, listContentReports, markOwnerNotified, receiptAllowed,
} from "./content-reports";
import { randomInt } from "node:crypto";
import { db } from "./db";
import { and, eq, isNull } from "drizzle-orm";
import { funnels, users } from "@shared/schema";

// Öffentlich und ohne Konto: eng begrenzt gegen Missbrauch.
const reportLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Zu viele Meldungen von diesem Anschluss. Bitte versuche es später erneut oder schreib uns eine E-Mail." },
});

const positiveId = z.string().regex(/^[1-9]\d*$/).transform(Number).refine(Number.isSafeInteger);

const handle = (label: string, handler: (req: Request, res: Response) => Promise<unknown>) => async (req: Request, res: Response) => {
  try {
    await handler(req, res);
  } catch (error) {
    if (error instanceof ContentReportError) {
      res.status(error.status).json({ error: error.message });
    } else if (error instanceof z.ZodError) {
      res.status(400).json({ error: error.errors[0]?.message ?? "Ungültige Eingabe", field: error.errors[0]?.path?.[0] });
    } else {
      console.error(`[Meldungen] ${label} fehlgeschlagen:`, error instanceof Error ? error.name : "unknown");
      res.status(500).json({ error: "Die Meldung konnte nicht verarbeitet werden. Bitte versuche es erneut oder schreib uns eine E-Mail." });
    }
  }
};

async function funnelContext(funnelId: number | null) {
  if (!funnelId) return null;
  const [row] = await db.select({ name: funnels.name, ownerEmail: users.email }).from(funnels)
    .innerJoin(users, eq(users.id, funnels.userId)).where(and(eq(funnels.id, funnelId), isNull(funnels.deletedAt)));
  return row ?? null;
}

/** Meldeweg für rechtswidrige Inhalte (Art. 16/17 DSA): öffentlich melden, im Admin entscheiden. */
export function registerContentReportRoutes(app: Express) {
  app.post("/api/public/content-reports", reportLimiter, handle("Meldung anlegen", async (req, res) => {
    // Honigtopf: Bots bekommen eine scheinbare Bestätigung, gespeichert wird nichts.
    if (typeof req.body?.website === "string" && req.body.website.length > 0) {
      return res.status(201).json({ reference: `TW-${String(randomInt(10 ** 7, 10 ** 8))}` });
    }
    const input = createContentReportSchema.parse(req.body);
    const report = await createContentReport({
      url: input.url, category: input.category, explanation: input.explanation, name: input.name, email: input.email,
    });
    const funnel = await funnelContext(report.funnelId);
    // Mails sind Zusatz: Die Meldung ist gespeichert, auch wenn der Versand scheitert.
    const mails: Promise<unknown>[] = [
      sendContentReportNotification({
        id: report.id, reference: report.reference, url: report.reportedUrl, categoryLabel: categoryLabel(report.category),
        explanation: report.explanation, reporterName: report.reporterName, reporterEmail: report.reporterEmail,
        funnelName: funnel?.name, ownerEmail: funnel?.ownerEmail,
      }),
    ];
    // Bestätigung ohne Link und je Adresse begrenzt: keine Mails an Dritte auf Zuruf.
    if (report.reporterEmail && await receiptAllowed(report.reporterEmail)) {
      mails.push(sendContentReportReceipt(report.reporterEmail, report.reference));
    }
    const results = await Promise.allSettled(mails);
    if (results.some((r) => r.status === "rejected")) console.error("[Meldungen] Benachrichtigung fehlgeschlagen");
    res.status(201).json({ reference: report.reference });
  }));

  app.get("/api/admin/content-reports", isAuthenticated, isAdmin, handle("Meldungen laden", async (req, res) => {
    const filter = String(req.query.status ?? "open");
    const status = filter === "decided" || filter === "all" ? filter : "open";
    const limit = Math.min(Math.max(parseInt(String(req.query.limit ?? "50"), 10) || 50, 1), 100);
    const offset = Math.max(parseInt(String(req.query.offset ?? "0"), 10) || 0, 0);
    res.json(await listContentReports(status, limit, offset));
  }));

  app.patch("/api/admin/content-reports/:id", isAuthenticated, isAdmin, handle("Meldung entscheiden", async (req, res) => {
    const id = positiveId.parse(req.params.id);
    const decision = decideContentReportSchema.parse(req.body);
    const { report, funnel, unpublished, changed } = await decideContentReport(id, decision);
    let reporterNotified = false;
    let ownerNotified: boolean | null = null;
    const reason = report.decisionNote ?? "";
    if (changed && report.status !== "in_review" && decision.notifyReporter && report.reporterEmail) {
      reporterNotified = await sendContentReportDecision(report.reporterEmail, report.reference, report.reportedUrl, report.status === "removed", reason)
        .catch(() => false);
    }
    // Art. 17 DSA: Die Begründung an den Kunden ist Pflicht. Scheitert der Versand,
    // wiederholt der Scheduler ihn (pendingOwnerNotices).
    if (report.status === "removed" && funnel && !report.ownerNotifiedAt) {
      ownerNotified = await sendContentRemovalNotice(funnel.ownerEmail, {
        reference: report.reference, funnelName: funnel.name, url: report.reportedUrl,
        categoryLabel: categoryLabel(report.category), reason,
      }).catch(() => false);
      if (ownerNotified) await markOwnerNotified(report.id);
    }
    res.json({ status: report.status, unpublished, reporterNotified, ownerNotified });
  }));
}
