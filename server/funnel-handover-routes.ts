import type { Express, Request, Response } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { createFunnelHandoverSchema } from "@shared/funnel-handover";
import { isAuthenticated, requirePro, requireVerifiedEmail } from "./auth";
import { sendFunnelHandoverEmail } from "./email";
import {
  acceptFunnelHandover, createFunnelHandover, declineFunnelHandover, HandoverError,
  listIncomingHandovers, listOutgoingHandovers, revokeFunnelHandover,
} from "./funnel-handovers";

const positiveId = z.string().regex(/^[1-9]\d*$/).transform(Number).refine(Number.isSafeInteger);
const sendLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator: (req) => String(req.user!.id),
  message: { error: "Zu viele Übergaben. Bitte versuche es später erneut." },
});

function actor(req: Request) {
  if (!req.user) throw new HandoverError(401, "Nicht autorisiert");
  return { userId: req.user.id, verifiedEmail: req.user.emailVerifiedAt ? req.user.email : null };
}

const id = (req: Request, key = "id") => positiveId.parse(req.params[key]);

const handle = (handler: (req: Request, res: Response) => Promise<unknown>) => async (req: Request, res: Response) => {
  try {
    await handler(req, res);
  } catch (error) {
    if (error instanceof HandoverError) {
      res.status(error.status).json({ error: error.message, ...(error.code ? { code: error.code } : {}) });
    } else if (error instanceof z.ZodError) {
      res.status(400).json({ error: error.errors[0]?.message ?? "Ungültige Eingabe" });
    } else {
      console.error("[Übergabe] Anfrage fehlgeschlagen:", error instanceof Error ? error.name : "unknown");
      res.status(500).json({ error: "Die Übergabe konnte nicht verarbeitet werden." });
    }
  }
};

/** Funnel an ein anderes Konto übergeben (unabhängige Kopie, Annahme durch den Empfänger). */
export function registerFunnelHandoverRoutes(app: Express) {
  const auth = [isAuthenticated, requireVerifiedEmail];

  app.post("/api/funnels/:id/handovers", ...auth, requirePro, sendLimiter, handle(async (req, res) => {
    const { userId, verifiedEmail } = actor(req);
    const { email } = createFunnelHandoverSchema.parse(req.body);
    const result = await createFunnelHandover(userId, verifiedEmail, id(req), email);
    let emailSent = false;
    try {
      emailSent = await sendFunnelHandoverEmail(email, result.funnelName, result.senderName, result.senderEmail);
    } catch (error) {
      console.error("[Übergabe] Benachrichtigung fehlgeschlagen:", error instanceof Error ? error.name : "unknown");
    }
    // Die Übergabe bleibt auch ohne Mail bestehen und erscheint nach der Anmeldung im Dashboard.
    res.status(201).json({ handover: result.handover, emailSent });
  }));

  app.get("/api/funnels/:id/handovers", ...auth, handle(async (req, res) => {
    const { userId } = actor(req);
    res.json(await listOutgoingHandovers(userId, id(req)));
  }));

  app.delete("/api/funnel-handovers/:id", ...auth, handle(async (req, res) => {
    const { userId } = actor(req);
    await revokeFunnelHandover(userId, id(req));
    res.status(204).send();
  }));

  app.get("/api/funnel-handovers/incoming", ...auth, handle(async (req, res) => {
    const { userId, verifiedEmail } = actor(req);
    res.json(await listIncomingHandovers(userId, verifiedEmail));
  }));

  app.post("/api/funnel-handovers/:id/accept", ...auth, handle(async (req, res) => {
    const { userId, verifiedEmail } = actor(req);
    res.status(201).json(await acceptFunnelHandover(userId, verifiedEmail, id(req)));
  }));

  app.post("/api/funnel-handovers/:id/decline", ...auth, handle(async (req, res) => {
    const { userId, verifiedEmail } = actor(req);
    await declineFunnelHandover(userId, verifiedEmail, id(req));
    res.status(204).send();
  }));
}
