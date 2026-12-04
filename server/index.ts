// Lädt .env im lokalen Development. Bereits gesetzte echte Env-Vars (Production)
// haben Vorrang — dotenv überschreibt vorhandene Variablen standardmäßig nicht.
import "dotenv/config";
import express, { type Request, Response, NextFunction } from "express";
import { isPlatformHost } from "@shared/platform-host";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { doubleCsrf } from "csrf-csrf";
import cookieParser from "cookie-parser";
import * as Sentry from "@sentry/node";
import { privateSentryOptions, serverErrorReport } from "./error-reporting";
import { registerRoutes } from "./routes";
import { serveStatic } from "./static";
import { createServer } from "http";
import { setupAuth, apiKeyAuth } from "./auth";
import { storage } from "./storage";
import { startAccountErasureWorker } from "./account-erasure-worker";
import { startRetentionWorker } from "./retention-worker";
import { startPlatformRetentionWorker } from "./platform-retention";
import { startAnalyticsRetentionWorker } from "./analytics-retention-worker";
import { startDeletedFunnelRetentionWorker } from "./deleted-funnel-retention";
import { startScheduler } from "./scheduler";
import { startRecruitingMailWorker } from "./recruiting-mail";
import { pool } from "./db";
import { assertErasureJournalReady } from "./erasure-journal";

// ============ ENV-VALIDIERUNG ============
// Fail-fast statt "gesund booten ohne DB/Session": Ein Server ohne diese
// Variablen nimmt Requests an und wirft bei jedem Zugriff 500er.
function validateEnv() {
  const isProd = process.env.NODE_ENV === "production";
  const required = isProd ? ["DATABASE_URL", "SESSION_SECRET"] : ["DATABASE_URL"];
  const missing = required.filter((name) => !process.env[name]);
  if (missing.length > 0) {
    console.error(`FATAL: Fehlende Umgebungsvariablen: ${missing.join(", ")}`);
    process.exit(1);
  }
  // Optionale Integrationen: laut warnen, aber nicht abbrechen
  const optional = ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_ID", "SMTP_HOST"];
  for (const name of optional.filter((n) => !process.env[n])) {
    console.warn(`WARNUNG: ${name} nicht gesetzt — zugehörige Funktion ist deaktiviert.`);
  }
}
validateEnv();

// ============ ERROR-TRACKING (Sentry) ============
// Nur aktiv, wenn SENTRY_DSN gesetzt ist — lokal/dev bleibt alles still.
const sentryEnabled = !!process.env.SENTRY_DSN;
if (sentryEnabled) {
  Sentry.init(privateSentryOptions(process.env.SENTRY_DSN!));
}

const app = express();
const httpServer = createServer(app);

declare module "http" {
  interface IncomingMessage {
    rawBody: unknown;
  }
}

// Security Headers
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        // connect.facebook.net: Browser-Meta-Pixel (fbevents.js) — lädt nur
        // nach Marketing-Consent, muss aber von der CSP erlaubt sein.
        scriptSrc: ["'self'", "'unsafe-inline'", "https://www.googletagmanager.com", "https://js.stripe.com", "https://connect.facebook.net"],
        // Fonts werden selbst gehostet (@fontsource) — Google-Font-Hosts
        // bewusst NICHT mehr erlaubt, damit kein Pre-Consent-Leak zurückkommt.
        styleSrc: ["'self'", "'unsafe-inline'"],
        fontSrc: ["'self'"],
        imgSrc: ["'self'", "data:", "https:", "blob:"],
        // www.facebook.com: Event-Beacons des Meta-Pixels (fetch/XHR zusätzlich
        // zu den Bild-Beacons, die imgSrc https: bereits abdeckt).
        connectSrc: ["'self'", "https://www.google-analytics.com", "https://api.stripe.com", "https://www.facebook.com"],
        frameSrc: ["'self'", "https://js.stripe.com", "https://www.youtube.com", "https://www.youtube-nocookie.com", "https://player.vimeo.com", "https://calendly.com", "https://cal.com", "https://app.cal.com"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        mediaSrc: ["'self'", "https:", "blob:"],
      },
    },
    crossOriginEmbedderPolicy: false, // Erlaubt Einbettung von externen Ressourcen (Bilder, Videos)
    referrerPolicy: { policy: "strict-origin-when-cross-origin" },
  }),
);

// Rate Limiting - Auth Endpoints
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 Minuten
  max: 20, // Max 20 Versuche pro Fenster
  message: { error: "Zu viele Anfragen. Bitte versuche es in 15 Minuten erneut." },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use("/api/auth/login", authLimiter);
app.use("/api/auth/register", authLimiter);
// Admin-Login/-Init nutzen dieselbe Passwort-Prüfung wie /api/auth/login und
// wären sonst eine ungedrosselte Brute-Force-Fläche fürs Admin-Konto.
app.use("/api/admin/login", authLimiter);
app.use("/api/admin/init", authLimiter);
// Reset-Token-Raten ebenfalls drosseln
app.use("/api/auth/reset-password", authLimiter);

// E-Mail-versendende Endpunkte strenger drosseln (E-Mail-Bombing/SMTP-Flut)
const emailFlowLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: { error: "Zu viele Anfragen. Bitte versuche es in 15 Minuten erneut." },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use("/api/auth/forgot-password", emailFlowLimiter);
app.use("/api/auth/resend-verification", emailFlowLimiter);

// Rate Limiting - Public Endpoints (Leads, Analytics)
const publicLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 Minute
  max: 60, // Max 60 Anfragen pro Minute
  message: { error: "Zu viele Anfragen. Bitte versuche es später erneut." },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use("/api/public", publicLimiter);

// Request Size Limit
app.use(
  express.json({
    limit: "1mb",
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  }),
);

app.use(express.urlencoded({ extended: false, limit: "1mb" }));

export function log(message: string, source = "express") {
  const formattedTime = new Date().toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  console.log(`${formattedTime} [${source}] ${message}`);
}

// Cookie parser (needed for CSRF)
app.use(cookieParser());

// Setup authentication (session + passport)
// Kundendomains dienen ausschließlich öffentlichen Funnels. Dort sollen weder
// Kontozugangsdaten eingegeben noch authentifizierte APIs verwendet werden.
app.use("/api", (req, res, next) => {
  if (isPlatformHost(req.hostname) || req.path.startsWith("/public/")) return next();
  return res.status(req.path === "/auth/user" ? 401 : 403).json({ error: "Bitte nutze für dein Konto https://trichterwerk.de.", code: "PLATFORM_HOST_REQUIRED" });
});
setupAuth(app);

// API-Key Auth (Enterprise): Bearer-Token als Alternative zu Session, nur für
// die freigegebenen Routen und mit eigenem Limit je Schlüssel.
app.use("/api", apiKeyAuth, rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 600,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: (_req, res) => res.locals.apiKeyId === undefined,
  keyGenerator: (_req, res) => `api-key:${res.locals.apiKeyId}`,
  message: { error: "Zu viele Anfragen mit diesem API-Key. Bitte warte einige Minuten." },
}));

// CSRF Protection (Double Submit Cookie)
const { doubleCsrfProtection, generateCsrfToken } = doubleCsrf({
  getSecret: () => process.env.CSRF_SECRET || process.env.SESSION_SECRET || "dev-csrf-secret",
  // Anonyme Consent-Anfragen haben noch keine gespeicherte Login-Session.
  // Der signierte Double-Submit-Cookie bleibt erforderlich; nach dem Login
  // binden wir das Token zusätzlich an die tatsächlich bestehende Session.
  getSessionIdentifier: (req: Request) => req.isAuthenticated() ? req.sessionID : "anonymous",
  cookieName: "__csrf",
  cookieOptions: {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
  },
  getCsrfTokenFromRequest: (req: Request) => req.headers["x-csrf-token"] as string,
});

// CSRF Token Endpoint
app.get("/api/auth/csrf-token", (req, res) => {
  const token = generateCsrfToken(req, res);
  res.json({ csrfToken: token });
});

// Apply CSRF protection to state-changing API requests
// Exclude: Stripe webhook, public endpoints, GET/HEAD/OPTIONS
app.use("/api", (req: Request, res: Response, next: NextFunction) => {
  // Skip safe methods
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    return next();
  }
  // Skip Stripe webhook (uses its own signature verification)
  if (req.path.startsWith("/webhooks/stripe")) {
    return next();
  }
  // Skip public endpoints (anonymous visitors)
  if (req.path.startsWith("/public/")) {
    return next();
  }
  // Skip auth endpoints (protected by Passport/session, not CSRF)
  if (req.path.startsWith("/auth/")) {
    return next();
  }
  // Skip admin login: Login-Endpunkte tragen die Credentials im Body und
  // brauchen kein CSRF (gleiche Klasse wie /auth/login). Anonyme Besucher
  // haben mangels gespeicherter Session ohnehin nie ein gültiges Token —
  // der Admin-Login war dadurch im Browser komplett blockiert. Brute-Force
  // ist über den authLimiter gedrosselt; /admin/init bleibt CSRF-frei aus
  // demselben Grund (eigene Credential-Prüfung + Limiter).
  if (req.path === "/admin/login" || req.path === "/admin/init") {
    return next();
  }
  // Skip API-Key authenticated requests (Bearer token replaces CSRF)
  if (req.headers.authorization?.startsWith("Bearer tw_")) {
    return next();
  }
  // Apply CSRF protection
  return doubleCsrfProtection(req, res, next);
});

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;

  // Bewusst KEINE Response-Bodies loggen: Lead-PII, CAPI-Tokens und
  // Webhook-Secrets landen sonst dauerhaft in den PM2-Logs (DSGVO + Security).
  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      log(`${req.method} ${path} ${res.statusCode} in ${duration}ms`);
    }
  });

  next();
});

// Health-Check für Uptime-Monitoring und Deploy-Verifikation: prüft die
// DB-Verbindung — der alte Check gegen statisches HTML konnte nie fehlschlagen.
app.get("/api/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ok", ...(process.env.APP_RELEASE_SHA ? { release: process.env.APP_RELEASE_SHA } : {}) });
  } catch (error) {
    console.error("Health check failed:", error);
    res.status(503).json({ status: "error", reason: "database" });
  }
});

(async () => {
  // Never expose restored contacts/files or send mail before erasures agree
  // with the independent journal. A failure aborts startup, including workers.
  await assertErasureJournalReady();
  // Initialize database (seed templates)
  try {
    await storage.seedTemplates();
    log("Database initialized", "database");
  } catch (error) {
    console.error("Failed to initialize database:", error);
    // Continue anyway - database might not be configured yet
  }

  await registerRoutes(httpServer, app);

  app.use((err: any, _req: Request, res: Response, next: NextFunction) => {
    const status = err.status || err.statusCode || 500;

    // Stack Traces nur intern loggen, nie an Client senden
    console.error("Internal Server Error:", err);
    if (sentryEnabled && status >= 500) {
      Sentry.captureEvent(serverErrorReport("http-handler"));
    }

    if (res.headersSent) {
      return next(err);
    }

    // In Production nur generische Fehlermeldungen an Client
    const message =
      process.env.NODE_ENV === "production" && status >= 500
        ? "Ein interner Fehler ist aufgetreten."
        : err.message || "Internal Server Error";

    return res.status(status).json({ message });
  });

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (process.env.NODE_ENV === "production") {
    serveStatic(app);
  } else {
    const { setupVite } = await import("./vite");
    await setupVite(httpServer, app);
  }

  // ALWAYS serve the app on the port specified in the environment variable PORT
  // Other ports are firewalled. Default to 5000 if not specified.
  // this serves both the API and the client.
  // It is the only port that is not firewalled.
  const port = parseInt(process.env.PORT || "5000", 10);
  httpServer.listen(
    {
      port,
      host: process.env.HOST || "0.0.0.0",
      // SO_REUSEPORT gibt es nur auf Linux — macOS (lokale Entwicklung,
      // Playwright-E2E) wirft sonst ENOTSUP beim listen().
      reusePort: process.platform === "linux",
    },
    () => {
      log(`serving on port ${port}`);
      // Hintergrund-Jobs (Free-Downgrade nach Trial-Ende) — nach dem Listen,
      // damit ein Job-Fehler den Serverstart nie verhindert.
      startScheduler();
      startRecruitingMailWorker();
      startRetentionWorker();
      startAnalyticsRetentionWorker();
      startPlatformRetentionWorker();
      startDeletedFunnelRetentionWorker();
  startAccountErasureWorker();
    },
  );

  // Graceful Shutdown: Deploys/Restarts kappen laufende Requests nicht mehr
  // hart — Server schließt, offene Verbindungen laufen aus, DB-Pool endet.
  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    log(`${signal} empfangen — fahre sauber herunter…`);
    httpServer.close(async () => {
      try {
        await pool.end();
      } catch {
        // Pool war ggf. schon zu
      }
      process.exit(0);
    });
    // Fallback: nach 10s hart beenden (hängende Keep-Alive-Verbindungen)
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));

  // Unhandled Rejections dürfen den Prozess nicht crashen — loggen + melden.
  process.on("unhandledRejection", (reason) => {
    console.error("Unhandled Rejection:", reason);
    if (sentryEnabled) {
      Sentry.captureEvent(serverErrorReport("unhandled-rejection"));
    }
  });
})().catch(async () => {
  // Never leave a half-started process alive after a restore gate failure.
  console.error("FATAL: Serverstart abgebrochen; Datenbank und Löschjournal prüfen.");
  await pool.end();
  process.exit(1);
});
