import type { Express, Request, Response } from "express";
import rateLimit from "express-rate-limit";
import multer from "multer";
import { IMPORT_LIMITS } from "@shared/account-export";
import { isAuthenticated, requireVerifiedEmail, getUserId } from "./auth";
import { ExportBusyError, streamAccountExport } from "./account-export";
import { importAccountExport, ImportError } from "./account-import";

const exportLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator: (req) => String(req.user!.id),
  message: { error: "Zu viele Exporte. Bitte versuche es später erneut." },
});

const importLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator: (req) => String(req.user!.id),
  message: { error: "Zu viele Importe. Bitte versuche es später erneut." },
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: IMPORT_LIMITS.zipBytes, files: 1 },
});

/** Kontoexport (ZIP, offene Formate) und Import von Funnels aus einem Export. */
export function registerAccountExportRoutes(app: Express) {
  app.get("/api/account/export", isAuthenticated, requireVerifiedEmail, exportLimiter, async (req: Request, res: Response) => {
    const userId = getUserId(req);
    if (!userId) return res.status(401).json({ error: "Nicht autorisiert" });
    const date = new Date().toISOString().slice(0, 10);
    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", `attachment; filename="trichterwerk-export-${date}.zip"`);
    res.setHeader("Cache-Control", "no-store");
    try {
      await streamAccountExport(userId, res);
      res.end();
    } catch (error) {
      if (error instanceof ExportBusyError && !res.headersSent) {
        res.removeHeader("Content-Disposition");
        return res.status(429).json({ error: "Gerade laufen viele Exporte. Bitte versuche es in einer Minute erneut." });
      }
      if (!res.destroyed) console.error("[Export] fehlgeschlagen:", error instanceof Error ? error.name : "unknown");
      // Wurde schon gestreamt, lässt sich kein JSON-Fehler mehr senden: Verbindung abbrechen.
      if (res.headersSent) res.destroy();
      else res.status(500).json({ error: "Der Export konnte nicht erstellt werden." });
    }
  });

  app.post("/api/account/import", isAuthenticated, requireVerifiedEmail, importLimiter, (req: Request, res: Response) => {
    upload.single("file")(req, res, async (uploadError: unknown) => {
      if (uploadError) {
        const tooLarge = (uploadError as { code?: string }).code === "LIMIT_FILE_SIZE";
        return res.status(tooLarge ? 413 : 400).json({ error: tooLarge ? "Das Archiv ist zu groß (höchstens 100 MB)." : "Die Datei konnte nicht hochgeladen werden." });
      }
      const userId = getUserId(req);
      if (!userId) return res.status(401).json({ error: "Nicht autorisiert" });
      if (!req.file) return res.status(400).json({ error: "Bitte wähle eine Exportdatei (.zip) aus." });
      try {
        res.status(201).json(await importAccountExport(userId, req.file.buffer));
      } catch (error) {
        if (error instanceof ImportError) return res.status(error.status).json({ error: error.message });
        console.error("[Import] fehlgeschlagen:", error instanceof Error ? error.name : "unknown");
        res.status(500).json({ error: "Der Import konnte nicht abgeschlossen werden." });
      }
    });
  });
}
