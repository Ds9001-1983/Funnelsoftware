import nodemailer from "nodemailer";
import { z } from "zod";

const SMTP_HOST = process.env.SMTP_HOST;
const SMTP_PORT = parseInt(process.env.SMTP_PORT || "587");
const SMTP_USER = process.env.SMTP_USER;
const SMTP_PASS = process.env.SMTP_PASS;
const FROM_EMAIL = process.env.FROM_EMAIL || "noreply@trichterwerk.de";
const APP_URL = process.env.APP_URL || "http://localhost:5000";
/** Postfach fuer Fehlermeldungen aus dem Produkt. Fallback ist die Adresse, die
 *  auch im Impressum und in den Marketing-Seiten steht. */
const BUG_REPORT_TO = process.env.BUG_REPORT_EMAIL || "info@superbrand.marketing";

const isConfigured = !!(SMTP_HOST && SMTP_USER && SMTP_PASS);

const transporter = isConfigured
  ? nodemailer.createTransport({
      host: SMTP_HOST,
      port: SMTP_PORT,
      secure: SMTP_PORT === 465,
      auth: {
        user: SMTP_USER,
        pass: SMTP_PASS,
      },
    })
  : null;

// Kürzere, feste Zeitgrenzen als der Standardtransporter: Ein Worker-Lease
// darf nicht während eines zehnminütigen SMTP-Socket-Timeouts auslaufen.
const recruitingTransporter = isConfigured
  ? nodemailer.createTransport({
      host: SMTP_HOST,
      port: SMTP_PORT,
      secure: SMTP_PORT === 465,
      auth: { user: SMTP_USER, pass: SMTP_PASS },
      connectionTimeout: 20_000,
      greetingTimeout: 20_000,
      socketTimeout: 30_000,
      dnsTimeout: 10_000,
      disableFileAccess: true,
      disableUrlAccess: true,
    })
  : null;

export interface RecruitingEmail {
  recipient: string;
  replyTo: string;
  senderName: string;
  subject: string;
  body: string;
  messageId?: string;
}

/** Ausschließlich In-Memory-/JSON-Transporte in isolierten lokalen Tests. */
export interface RecruitingEmailTransport {
  sendMail(options: nodemailer.SendMailOptions): Promise<{
    messageId?: string;
    accepted?: unknown[];
    rejected?: unknown[];
  }>;
}

export type RecruitingEmailResult =
  | { status: "sent"; messageId: string | null }
  | { status: "retryable" | "failed" | "uncertain"; errorCode: string };

export function assertRecruitingTestTransportAllowed(): void {
  let databaseUrl: URL;
  try { databaseUrl = new URL(process.env.DATABASE_URL || ""); }
  catch { throw new Error("Recruiting test transport requires an isolated loopback test database"); }
  const database = decodeURIComponent(databaseUrl.pathname.slice(1));
  if (process.env.NODE_ENV !== "test"
    || !["postgres:", "postgresql:"].includes(databaseUrl.protocol)
    || !["localhost", "127.0.0.1", "[::1]"].includes(databaseUrl.hostname)
    || databaseUrl.hash || Array.from(databaseUrl.searchParams).some(([key, value]) => key !== "options" || !/^-c search_path=recruiting_mail_test_[a-f0-9]+$/.test(value))
    || !(database === "funnelsoftware_e2e" || /^[a-zA-Z0-9_]+_test$/.test(database))) {
    throw new Error("Recruiting test transport requires an isolated loopback test database");
  }
}

/** Keine Rohfehlermeldungen speichern: SMTP-Fehler können Empfänger und Text enthalten. */
function recruitingEmailFailure(error: unknown): RecruitingEmailResult {
  const smtp = error && typeof error === "object"
    ? error as { code?: string; responseCode?: number }
    : {};
  if (typeof smtp.responseCode === "number" && smtp.responseCode >= 400 && smtp.responseCode < 500) {
    return { status: "retryable", errorCode: `smtp_${smtp.responseCode}` };
  }
  if (typeof smtp.responseCode === "number" && smtp.responseCode >= 500 && smtp.responseCode < 600) {
    return { status: "failed", errorCode: `smtp_${smtp.responseCode}` };
  }
  // Diese Fehler entstehen vor einer SMTP-Annahme. CONN allein genügt nicht:
  // Nodemailer bezeichnet auch Socket-Timeouts nach DATA als CONN.
  if (["EDNS", "ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED"].includes(smtp.code || "")) {
    return { status: "retryable", errorCode: "smtp_connection_unavailable" };
  }
  if (smtp.code === "EAUTH") return { status: "failed", errorCode: "smtp_authentication_failed" };
  if (smtp.code === "ETLS") return { status: "failed", errorCode: "smtp_tls_failed" };
  if (smtp.code === "EENVELOPE") return { status: "failed", errorCode: "smtp_envelope_rejected" };
  return { status: "uncertain", errorCode: "smtp_acceptance_unknown" };
}

/** Sendet ausschließlich gespeicherte Text-Snapshots, nie Besucher-HTML. */
export async function sendRecruitingEmail(
  message: RecruitingEmail,
  options: { transport?: RecruitingEmailTransport } = {},
): Promise<RecruitingEmailResult> {
  if (options.transport) assertRecruitingTestTransportAllowed();
  const activeTransport = options.transport || recruitingTransporter;
  if (!activeTransport) return { status: "failed", errorCode: "smtp_not_configured" };
  const email = z.string().email();
  if (![message.recipient, message.replyTo, FROM_EMAIL].every(value => email.safeParse(value).success)
    || /[\r\n\u0000]/.test(`${message.subject}${message.senderName}${message.messageId || ""}`)
    || !message.subject.trim() || !message.senderName.trim()
    || message.subject.length > 1_000 || message.senderName.length > 200 || message.body.length > 30_000) {
    return { status: "failed", errorCode: "invalid_message" };
  }
  try {
    const result = await activeTransport.sendMail({
      from: { name: message.senderName, address: FROM_EMAIL },
      to: { name: "", address: message.recipient },
      replyTo: { name: "", address: message.replyTo },
      subject: message.subject,
      text: message.body,
      html: `<!doctype html><html lang="de"><meta charset="utf-8"><body><div style="font-family:Arial,sans-serif;line-height:1.6;white-space:pre-wrap">${escapeHtml(message.body)}</div></body></html>`,
      ...(message.messageId ? { messageId: message.messageId } : {}),
      disableFileAccess: true,
      disableUrlAccess: true,
    });
    if (result.accepted && result.accepted.length === 0) {
      return { status: "failed", errorCode: "smtp_recipient_rejected" };
    }
    return { status: "sent", messageId: result.messageId || message.messageId || null };
  } catch (error) {
    return recruitingEmailFailure(error);
  }
}

export async function sendWorkspaceInviteEmail(
  email: string,
  workspaceName: string,
  inviterName: string,
): Promise<boolean> {
  const result = await sendRecruitingEmail({
    recipient: email,
    replyTo: FROM_EMAIL,
    senderName: "Trichterwerk",
    subject: "Einladung in einen Kundenbereich bei Trichterwerk",
    body: `${inviterName} hat dich in den Kundenbereich „${workspaceName}“ eingeladen.\n\nMelde dich mit dieser E-Mail-Adresse an oder registriere dich kostenlos. Öffne anschließend die Einladung unter:\n${APP_URL}/workspaces\n\nDu erhältst Zugriff, sobald du die Einladung annimmst.`,
  });
  return result.status === "sent";
}

/** Entfernt URLs und Domains aus frei gewählten Namen, bevor sie in Mails landen. */
export function withoutLinks(value: string): string {
  return value
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, "[Link entfernt]")
    .replace(/\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:de|com|net|org|io|info|app|link|xyz|ch|at|eu|biz|ru|top|shop|online|site)\b\S*/gi, "[Link entfernt]")
    .slice(0, 120);
}

/**
 * Funnel-Übergabe: Der Empfänger nimmt im Dashboard an (Anmeldung oder kostenlose
 * Registrierung mit dieser Adresse). Klartext wie bei Kundenbereich-Einladungen.
 */
export async function sendFunnelHandoverEmail(
  email: string,
  rawFunnelName: string,
  rawSenderName: string,
  senderEmail: string,
): Promise<boolean> {
  // Frei wählbare Namen dürfen keine Links in eine Mail von Trichterwerk tragen (Phishing).
  const funnelName = withoutLinks(rawFunnelName);
  const senderName = withoutLinks(rawSenderName);
  const result = await sendRecruitingEmail({
    recipient: email,
    replyTo: senderEmail,
    senderName: "Trichterwerk",
    subject: `${senderName} möchte dir einen Funnel übergeben`,
    body: `${senderName} (${senderEmail}) möchte dir den Funnel „${funnelName}“ bei Trichterwerk übergeben.\n\nDu erhältst eine eigene Kopie in deinem Konto, die du bearbeiten und veröffentlichen kannst. Leads, Statistiken und Integrationen werden nicht übertragen.\n\nMelde dich mit dieser E-Mail-Adresse an oder registriere dich kostenlos. Die Übergabe findest du anschließend im Dashboard:\n${APP_URL}/dashboard\n\nDie Übergabe ist 30 Tage gültig. Wenn du ${senderName} nicht kennst, kannst du diese Nachricht ignorieren.`,
  });
  return result.status === "sent";
}

// ============ MELDUNGEN RECHTSWIDRIGER INHALTE (Art. 16/17 DSA) ============

const CONTENT_REPORT_TO = process.env.CONTENT_REPORT_EMAIL || BUG_REPORT_TO;

async function sendPlain(recipient: string, subject: string, body: string): Promise<boolean> {
  const result = await sendRecruitingEmail({ recipient, replyTo: CONTENT_REPORT_TO, senderName: "Trichterwerk", subject, body });
  return result.status === "sent";
}

/** Eingangsbestätigung an die meldende Person (Art. 16 Abs. 4 DSA). */
export async function sendContentReportReceipt(email: string, reference: string): Promise<boolean> {
  // Bewusst ohne die gemeldete Adresse: Die Mail geht an eine nicht bestätigte Adresse
  // und darf nicht als Träger fremder Links dienen.
  return sendPlain(email, `Deine Meldung ${reference} ist eingegangen`,
    `Vielen Dank für deine Meldung über trichterwerk.de/inhalt-melden.\n\nAktenzeichen: ${reference}\n\nWir prüfen die Meldung sorgfältig und ohne automatisierte Entscheidung. Über das Ergebnis informieren wir dich per E-Mail. Rückfragen beantworten wir unter Angabe des Aktenzeichens.\n\nTrichterwerk`);
}

/** Benachrichtigung an den Betreiber mit allen Angaben. */
export async function sendContentReportNotification(report: {
  id: number; reference: string; url: string; categoryLabel: string; explanation: string;
  reporterName?: string | null; reporterEmail?: string | null; funnelName?: string | null; ownerEmail?: string | null;
}): Promise<boolean> {
  const row = (label: string, value: string) =>
    `<tr><td style="padding:8px 12px;color:#52525b;font-size:14px;border-bottom:1px solid #f4f4f5;white-space:nowrap;"><strong>${label}:</strong></td><td style="padding:8px 12px;color:#18181b;font-size:14px;border-bottom:1px solid #f4f4f5;word-break:break-word;">${value}</td></tr>`;
  const rows = [
    row("Aktenzeichen", escapeHtml(report.reference)),
    row("Kategorie", escapeHtml(report.categoryLabel)),
    row("Adresse", escapeHtml(report.url)),
    row("Funnel", report.funnelName ? `${escapeHtml(report.funnelName)} (Kunde: ${escapeHtml(report.ownerEmail || "unbekannt")})` : "nicht zugeordnet"),
    row("Meldende Person", report.reporterEmail ? `${escapeHtml(report.reporterName || "")} (${escapeHtml(report.reporterEmail)})` : "anonym"),
  ].join("");
  const html = baseTemplate(`
    <h2 style="margin:0 0 16px;color:#18181b;font-size:20px;">Neue Meldung eines Inhalts ${escapeHtml(report.reference)}</h2>
    <div style="margin:0 0 24px;padding:16px;background:#fef2f2;border-left:4px solid #ef4444;border-radius:6px;color:#18181b;font-size:15px;line-height:1.6;white-space:pre-wrap;">${escapeHtml(report.explanation)}</div>
    <table style="width:100%;border-collapse:collapse;background:#f9fafb;border-radius:8px;overflow:hidden;margin:0 0 24px;">${rows}</table>
    <p style="margin:0;color:#52525b;font-size:14px;">Bitte zeitnah im Admin-Bereich prüfen und entscheiden: ${escapeHtml(`${APP_URL}/admin#meldung-${report.id}`)}</p>
  `);
  return sendEmail(CONTENT_REPORT_TO, `Meldung ${report.reference}: ${report.categoryLabel}`, html);
}

/** Entscheidung an die meldende Person (Art. 16 Abs. 5 DSA). */
export async function sendContentReportDecision(email: string, reference: string, url: string, removed: boolean, reason: string): Promise<boolean> {
  return sendPlain(email, `Ergebnis deiner Meldung ${reference}`,
    `Wir haben deine Meldung ${reference} zu folgendem Inhalt geprüft:\n${url}\n\nErgebnis: ${removed ? "Der Inhalt wurde gesperrt." : "Wir haben keinen Verstoß festgestellt, der Inhalt bleibt online."}\n\nBegründung:\n${reason}\n\nDie Entscheidung wurde von einem Menschen getroffen, ohne automatisierte Bewertung. Wenn du nicht einverstanden bist, antworte auf diese E-Mail. Der Rechtsweg bleibt dir unbenommen.\n\nTrichterwerk`);
}

/** Begründung an den Kunden, dessen Inhalt gesperrt wurde (Art. 17 DSA). */
export async function sendContentRemovalNotice(email: string, notice: {
  reference: string; funnelName: string; url: string; categoryLabel: string; reason: string;
}): Promise<boolean> {
  return sendPlain(email, `Dein Funnel „${notice.funnelName.replace(/[\r\n]/g, " ").slice(0, 120)}“ wurde gesperrt`,
    `Wir haben eine Meldung zu deinem Funnel „${notice.funnelName}“ geprüft (Aktenzeichen ${notice.reference}).\n\nBetroffener Inhalt: ${notice.url}\nMaßnahme: Der Funnel wurde offline genommen und kann bis zur Klärung nicht erneut veröffentlicht, dupliziert oder übergeben werden. Deine Inhalte und Leads bleiben in deinem Konto erhalten.\nGemeldete Kategorie: ${notice.categoryLabel}\n\nBegründung:\n${notice.reason}\n\nGrundlage sind die Meldung eines Dritten, unsere Prüfung des Inhalts und unsere Nutzungsbedingungen bzw. das geltende Recht. Die Entscheidung wurde von einem Menschen getroffen, ohne automatisierte Bewertung.\n\nWiderspruch: Antworte auf diese E-Mail und erläutere, warum der Inhalt aus deiner Sicht zulässig ist. Wir prüfen den Widerspruch erneut. Der Rechtsweg bleibt dir unbenommen.\n\nTrichterwerk`);
}

/**
 * HTML-Escaping für nutzer-/besuchergesteuerte Werte in E-Mail-Templates.
 * Lead-Felder kommen ungefiltert vom öffentlichen Funnel-Formular — ohne
 * Escaping kann ein Besucher HTML/Links in die Owner-Mail injizieren (Phishing).
 */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function baseTemplate(content: string, footerNote = "Diese E-Mail wurde automatisch versendet. Bitte antworte nicht direkt auf diese E-Mail."): string {
  return `
<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:560px;margin:40px auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.1);">
    <!-- Header -->
    <div style="background:linear-gradient(135deg,#6366f1,#8b5cf6);padding:32px 40px;text-align:center;">
      <h1 style="margin:0;color:#ffffff;font-size:24px;font-weight:700;letter-spacing:-0.5px;">Trichterwerk</h1>
    </div>
    <!-- Content -->
    <div style="padding:40px;">
      ${content}
    </div>
    <!-- Footer -->
    <div style="padding:24px 40px;background:#fafafa;border-top:1px solid #e4e4e7;text-align:center;">
      <p style="margin:0;color:#a1a1aa;font-size:12px;">
        &copy; ${new Date().getFullYear()} Trichterwerk by SUPERBRAND.marketing
      </p>
      <p style="margin:8px 0 0;color:#a1a1aa;font-size:12px;">
        ${footerNote}
      </p>
    </div>
  </div>
</body>
</html>`;
}

/** Optionale Zusaetze fuer einzelne Mails. Bewusst schmal gehalten: bis auf die
 *  Fehlermeldungen kommt jede Mail dieses Moduls ohne Anhang und ohne Reply-To aus. */
interface SendEmailOptions {
  /** Antwortadresse — bei Fehlermeldungen der Melder, damit eine Antwort direkt bei ihm landet. */
  replyTo?: string;
  /** Dateianhaenge (nodemailer-Format). Nur mit In-Memory-Buffern verwenden. */
  attachments?: { filename: string; content: Buffer; contentType?: string }[];
}

async function sendEmail(
  to: string,
  subject: string,
  html: string,
  options?: SendEmailOptions,
): Promise<boolean> {
  if (!transporter) {
    console.log(`[Email] SMTP nicht konfiguriert. E-Mail an ${to} wird nicht gesendet.`);
    console.log(`[Email] Betreff: ${subject}`);
    return false;
  }

  try {
    await transporter.sendMail({
      from: `"Trichterwerk" <${FROM_EMAIL}>`,
      to,
      subject,
      html,
      ...(options?.replyTo ? { replyTo: options.replyTo } : {}),
      ...(options?.attachments?.length ? { attachments: options.attachments } : {}),
    });
    console.log(`[Email] Erfolgreich gesendet an ${to}: ${subject}`);
    return true;
  } catch (error) {
    console.error(`[Email] Fehler beim Senden an ${to}:`, error);
    return false;
  }
}

export async function sendPasswordResetEmail(email: string, token: string): Promise<boolean> {
  const resetLink = `${APP_URL}/reset-password?token=${token}`;

  const html = baseTemplate(`
    <h2 style="margin:0 0 16px;color:#18181b;font-size:20px;">Passwort zurücksetzen</h2>
    <p style="margin:0 0 24px;color:#52525b;font-size:15px;line-height:1.6;">
      Du hast angefordert, dein Passwort zurückzusetzen. Klicke auf den Button um ein neues Passwort zu wählen.
    </p>
    <div style="text-align:center;margin:32px 0;">
      <a href="${resetLink}" style="display:inline-block;background:#6366f1;color:#ffffff;text-decoration:none;padding:14px 32px;border-radius:8px;font-weight:600;font-size:15px;">
        Neues Passwort setzen
      </a>
    </div>
    <p style="margin:0 0 8px;color:#71717a;font-size:13px;">
      Dieser Link ist <strong>1 Stunde</strong> gültig. Falls du kein neues Passwort angefordert hast, kannst du diese E-Mail ignorieren.
    </p>
    <p style="margin:16px 0 0;color:#a1a1aa;font-size:12px;word-break:break-all;">
      Link funktioniert nicht? Kopiere diese URL: ${resetLink}
    </p>
  `);

  return sendEmail(email, "Passwort zurücksetzen – Trichterwerk", html);
}

export async function sendVerificationEmail(email: string, token: string): Promise<boolean> {
  const verifyLink = `${APP_URL}/verify-email?token=${token}`;

  const html = baseTemplate(`
    <h2 style="margin:0 0 16px;color:#18181b;font-size:20px;">E-Mail-Adresse bestätigen</h2>
    <p style="margin:0 0 24px;color:#52525b;font-size:15px;line-height:1.6;">
      Willkommen bei Trichterwerk! Bitte bestätige deine E-Mail-Adresse, um alle Funktionen nutzen zu können.
    </p>
    <div style="text-align:center;margin:32px 0;">
      <a href="${verifyLink}" style="display:inline-block;background:#6366f1;color:#ffffff;text-decoration:none;padding:14px 32px;border-radius:8px;font-weight:600;font-size:15px;">
        E-Mail bestätigen
      </a>
    </div>
    <p style="margin:0;color:#71717a;font-size:13px;">
      Falls du dich nicht bei Trichterwerk registriert hast, kannst du diese E-Mail ignorieren.
    </p>
    <p style="margin:16px 0 0;color:#a1a1aa;font-size:12px;word-break:break-all;">
      Link funktioniert nicht? Kopiere diese URL: ${verifyLink}
    </p>
  `);

  return sendEmail(email, "E-Mail bestätigen – Trichterwerk", html);
}

export async function sendWelcomeEmail(email: string, displayName?: string): Promise<boolean> {
  const name = displayName || "dort";
  const loginLink = `${APP_URL}/login`;

  const html = baseTemplate(`
    <h2 style="margin:0 0 16px;color:#18181b;font-size:20px;">Willkommen bei Trichterwerk!</h2>
    <p style="margin:0 0 24px;color:#52525b;font-size:15px;line-height:1.6;">
      Hallo ${name}, schön dass du dabei bist! Deine 14-tägige Testphase hat begonnen.
    </p>
    <div style="background:#f4f4f5;border-radius:8px;padding:20px;margin:0 0 24px;">
      <p style="margin:0 0 12px;color:#18181b;font-weight:600;font-size:14px;">Deine nächsten Schritte:</p>
      <p style="margin:0 0 8px;color:#52525b;font-size:14px;">1. Erstelle deinen ersten Funnel</p>
      <p style="margin:0 0 8px;color:#52525b;font-size:14px;">2. Wähle ein Template oder starte von Null</p>
      <p style="margin:0;color:#52525b;font-size:14px;">3. Veröffentliche und sammle Leads</p>
    </div>
    <div style="text-align:center;margin:32px 0;">
      <a href="${loginLink}" style="display:inline-block;background:#6366f1;color:#ffffff;text-decoration:none;padding:14px 32px;border-radius:8px;font-weight:600;font-size:15px;">
        Jetzt loslegen
      </a>
    </div>
  `);

  return sendEmail(email, "Willkommen bei Trichterwerk! 🚀", html);
}

export interface LeadNotificationOptions {
  /** Antworten aus dem Funnel (Beschriftung und Wert), bereits gekürzt. */
  answers?: { label: string; value: string }[];
  /** Ziel des Buttons relativ zur App, z. B. "/workspaces/3". */
  linkPath?: string;
  linkLabel?: string;
  /** Bezeichnung im Betreff und in der Überschrift, z. B. "Anfrage". */
  noun?: string;
  /** Name des Kundenbereichs für Kundenzugänge. */
  workspaceName?: string;
}

const MAIL_ADDRESS = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;

/** Reply-To nur mit einer unauffälligen Adresse setzen, nie mit Freitext. */
export function safeReplyTo(value: string | null | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed && trimmed.length <= 254 && MAIL_ADDRESS.test(trimmed) ? trimmed : undefined;
}

export async function sendLeadNotificationEmail(
  recipient: string,
  leadData: {
    name?: string | null;
    email?: string | null;
    phone?: string | null;
    company?: string | null;
    message?: string | null;
  },
  funnelName: string,
  options: LeadNotificationOptions = {},
): Promise<boolean> {
  const link = `${APP_URL}${options.linkPath ?? "/leads"}`;
  const noun = options.noun ?? "Lead";
  const article = noun === "Lead" ? "ein neuer" : "eine neue";
  const heading = noun === "Lead" ? "Neuer Lead eingegangen!" : `Neue ${noun} eingegangen!`;
  const cell = "padding:8px 12px;font-size:14px;border-bottom:1px solid #f4f4f5;vertical-align:top;";
  const row = (label: string, value: string) =>
    `<tr><td style="${cell}color:#52525b;width:40%;"><strong>${label}</strong></td><td style="${cell}color:#18181b;white-space:pre-wrap;">${value}</td></tr>`;

  // Besucher-Eingaben escapen — sonst HTML-/Link-Injection in die Mail
  const name = leadData.name && escapeHtml(leadData.name);
  const email = leadData.email && escapeHtml(leadData.email);
  const phone = leadData.phone && escapeHtml(leadData.phone);
  const company = leadData.company && escapeHtml(leadData.company);
  const message = leadData.message && escapeHtml(leadData.message);

  const fieldsHtml = [
    name && row("Name:", name),
    email && row("E-Mail:", `<a href="mailto:${email}">${email}</a>`),
    phone && row("Telefon:", `<a href="tel:${phone.replace(/[^+\d]/g, "")}">${phone}</a>`),
    company && row("Firma:", company),
    message && row("Nachricht:", message),
  ].filter(Boolean).join("");
  const answersHtml = (options.answers ?? [])
    .map((answer) => row(`${escapeHtml(answer.label)}:`, escapeHtml(answer.value)))
    .join("");
  const replyTo = safeReplyTo(leadData.email);
  const where = options.workspaceName
    ? `im Kundenbereich <strong>"${escapeHtml(options.workspaceName)}"</strong> über den Funnel <strong>"${escapeHtml(funnelName)}"</strong>`
    : `über deinen Funnel <strong>"${escapeHtml(funnelName)}"</strong>`;

  const html = baseTemplate(`
    <h2 style="margin:0 0 16px;color:#18181b;font-size:20px;">${heading}</h2>
    <p style="margin:0 0 24px;color:#52525b;font-size:15px;line-height:1.6;">
      Soeben ist ${where} ${article} ${escapeHtml(noun)} eingegangen.${replyTo ? " Wenn du auf diese E-Mail antwortest, geht deine Antwort direkt an die anfragende Person." : ""}
    </p>
    ${fieldsHtml ? `<table style="width:100%;border-collapse:collapse;background:#f9fafb;border-radius:8px;overflow:hidden;margin:0 0 24px;">${fieldsHtml}</table>` : ""}
    ${answersHtml ? `<h3 style="margin:0 0 8px;color:#18181b;font-size:16px;">Antworten</h3><table style="width:100%;border-collapse:collapse;background:#f9fafb;border-radius:8px;overflow:hidden;margin:0 0 24px;">${answersHtml}</table>` : ""}
    <div style="text-align:center;margin:32px 0;">
      <a href="${link}" style="display:inline-block;background:#6366f1;color:#ffffff;text-decoration:none;padding:14px 32px;border-radius:8px;font-weight:600;font-size:15px;">
        ${escapeHtml(options.linkLabel ?? "Alle Leads ansehen")}
      </a>
    </div>
  `, replyTo
    ? "Diese E-Mail wurde automatisch versendet. Antworten gehen direkt an die anfragende Person."
    : undefined);

  const subject = `Neue${noun === "Lead" ? "r" : ""} ${noun}: ${leadData.name || "Unbekannt"} via ${funnelName}`.replace(/[\r\n]+/g, " ").slice(0, 200);
  return sendEmail(recipient, subject, html, replyTo ? { replyTo } : undefined);
}

// ============ LIFECYCLE-MAILS (server/scheduler.ts + Stripe-Webhook) ============
// Alle Versände laufen über das email_log-Dedupe (storage.tryLogEmail) —
// die Funktionen hier bauen nur Template + Versand.

/** Trial endet in ~3 Tagen: Erinnerung mit Feature-Verlust-Liste + Upgrade-CTA. */
export async function sendTrialEndingSoonEmail(
  email: string,
  displayName: string | null | undefined,
  daysLeft: number,
): Promise<boolean> {
  const name = displayName ? escapeHtml(displayName) : "dort";
  const upgradeLink = `${APP_URL}/settings#billing`;

  const html = baseTemplate(`
    <h2 style="margin:0 0 16px;color:#18181b;font-size:20px;">Noch ${daysLeft} ${daysLeft === 1 ? "Tag" : "Tage"} volle Pro-Features</h2>
    <p style="margin:0 0 24px;color:#52525b;font-size:15px;line-height:1.6;">
      Hallo ${name}, deine Pro-Testphase endet bald. Keine Sorge: Dein Account läuft
      danach automatisch im <strong>kostenlosen Free-Plan</strong> weiter — dein zuletzt
      bearbeiteter Funnel bleibt online.
    </p>
    <div style="background:#f4f4f5;border-radius:8px;padding:20px;margin:0 0 24px;">
      <p style="margin:0 0 12px;color:#18181b;font-weight:600;font-size:14px;">Nach der Testphase entfallen:</p>
      <p style="margin:0 0 8px;color:#52525b;font-size:14px;">• Unbegrenzte veröffentlichte Funnels (Free: 1)</p>
      <p style="margin:0 0 8px;color:#52525b;font-size:14px;">• Unbegrenzte Leads (Free: 100 sichtbar pro Monat)</p>
      <p style="margin:0 0 8px;color:#52525b;font-size:14px;">• Eigene Domain, Teams &amp; KI-Generator</p>
      <p style="margin:0;color:#52525b;font-size:14px;">• Entfernbares „Erstellt mit Trichterwerk“-Badge</p>
    </div>
    <div style="text-align:center;margin:32px 0;">
      <a href="${upgradeLink}" style="display:inline-block;background:#6366f1;color:#ffffff;text-decoration:none;padding:14px 32px;border-radius:8px;font-weight:600;font-size:15px;">
        Pro behalten — 49 €/Monat
      </a>
    </div>
    <p style="margin:0;color:#a1a1aa;font-size:13px;text-align:center;">
      Monatlich kündbar · Endpreis inkl. MwSt.
    </p>
  `);

  return sendEmail(email, `Deine Pro-Testphase endet in ${daysLeft} ${daysLeft === 1 ? "Tag" : "Tagen"}`, html);
}

/** Nach dem Free-Downgrade: welcher Funnel blieb online, was wurde depubliziert. */
export async function sendFreeDowngradeEmail(
  email: string,
  displayName: string | null | undefined,
  keptFunnelName: string | null,
  demotedCount: number,
): Promise<boolean> {
  const name = displayName ? escapeHtml(displayName) : "dort";
  const upgradeLink = `${APP_URL}/settings#billing`;
  const kept = keptFunnelName
    ? `Dein Funnel <strong>„${escapeHtml(keptFunnelName)}“</strong> bleibt online.`
    : "Du kannst jederzeit einen Funnel veröffentlichen.";
  const demoted =
    demotedCount > 0
      ? `<p style="margin:0 0 24px;color:#52525b;font-size:15px;line-height:1.6;">
           ${demotedCount === 1 ? "Ein weiterer veröffentlichter Funnel wurde" : `${demotedCount} weitere veröffentlichte Funnels wurden`}
           auf „Entwurf“ gesetzt — nichts ist gelöscht, mit einem Upgrade schaltest du alles wieder live.
         </p>`
      : "";

  const html = baseTemplate(`
    <h2 style="margin:0 0 16px;color:#18181b;font-size:20px;">Du bist jetzt im Free-Plan</h2>
    <p style="margin:0 0 16px;color:#52525b;font-size:15px;line-height:1.6;">
      Hallo ${name}, deine Pro-Testphase ist vorbei — dein Account läuft kostenlos weiter.
      ${kept}
    </p>
    ${demoted}
    <div style="background:#f4f4f5;border-radius:8px;padding:20px;margin:0 0 24px;">
      <p style="margin:0 0 12px;color:#18181b;font-weight:600;font-size:14px;">Dein Free-Plan:</p>
      <p style="margin:0 0 8px;color:#52525b;font-size:14px;">• 1 veröffentlichter Funnel, unbegrenzte Entwürfe</p>
      <p style="margin:0 0 8px;color:#52525b;font-size:14px;">• 100 sichtbare Leads pro Monat (alle werden gespeichert)</p>
      <p style="margin:0;color:#52525b;font-size:14px;">• Alle Templates &amp; Editor-Funktionen</p>
    </div>
    <div style="text-align:center;margin:32px 0;">
      <a href="${upgradeLink}" style="display:inline-block;background:#6366f1;color:#ffffff;text-decoration:none;padding:14px 32px;border-radius:8px;font-weight:600;font-size:15px;">
        Auf Pro upgraden
      </a>
    </div>
  `);

  return sendEmail(email, "Deine Testphase ist vorbei — dein Account läuft kostenlos weiter", html);
}

/** Re-Engagement nach 14 Tagen Inaktivität (einmalig pro Account). */
export async function sendReEngagementEmail(
  email: string,
  displayName: string | null | undefined,
): Promise<boolean> {
  const name = displayName ? escapeHtml(displayName) : "dort";
  const loginLink = `${APP_URL}/login`;

  const html = baseTemplate(`
    <h2 style="margin:0 0 16px;color:#18181b;font-size:20px;">Dein Funnel wartet auf dich</h2>
    <p style="margin:0 0 24px;color:#52525b;font-size:15px;line-height:1.6;">
      Hallo ${name}, du warst eine Weile nicht mehr bei Trichterwerk. Dein Account
      und deine Funnels sind noch da — und mit den fertigen Vorlagen ist ein
      Funnel in unter einer Stunde live.
    </p>
    <div style="text-align:center;margin:32px 0;">
      <a href="${loginLink}" style="display:inline-block;background:#6366f1;color:#ffffff;text-decoration:none;padding:14px 32px;border-radius:8px;font-weight:600;font-size:15px;">
        Weitermachen
      </a>
    </div>
    <p style="margin:0;color:#a1a1aa;font-size:13px;text-align:center;">
      Fragen oder Feedback? Antworte einfach auf diese E-Mail an info@superbrand.marketing.
    </p>
  `);

  return sendEmail(email, "Dein Funnel wartet auf dich", html);
}

/** Dunning: Zahlung fehlgeschlagen — CTA ins Stripe-Portal (Settings → Billing). */
export async function sendPaymentFailedEmail(
  email: string,
  displayName: string | null | undefined,
): Promise<boolean> {
  const name = displayName ? escapeHtml(displayName) : "dort";
  const billingLink = `${APP_URL}/settings#billing`;

  const html = baseTemplate(`
    <h2 style="margin:0 0 16px;color:#18181b;font-size:20px;">Deine Zahlung konnte nicht verarbeitet werden</h2>
    <p style="margin:0 0 24px;color:#52525b;font-size:15px;line-height:1.6;">
      Hallo ${name}, die letzte Abbuchung für dein Pro-Abo ist fehlgeschlagen.
      Dein Zugang bleibt vorerst aktiv — Stripe versucht es automatisch erneut.
      Damit nichts unterbrochen wird, aktualisiere am besten kurz deine Zahlungsmethode.
    </p>
    <div style="text-align:center;margin:32px 0;">
      <a href="${billingLink}" style="display:inline-block;background:#6366f1;color:#ffffff;text-decoration:none;padding:14px 32px;border-radius:8px;font-weight:600;font-size:15px;">
        Zahlungsmethode aktualisieren
      </a>
    </div>
  `);

  return sendEmail(email, "Zahlung fehlgeschlagen — bitte Zahlungsmethode prüfen", html);
}

/** Free-Limit erreicht: Funnel sammelt weiter, Leads über dem Limit sind maskiert. */
export async function sendLeadLimitReachedEmail(
  email: string,
  displayName: string | null | undefined,
  funnelName: string,
): Promise<boolean> {
  const name = displayName ? escapeHtml(displayName) : "dort";
  const upgradeLink = `${APP_URL}/settings#billing`;

  const html = baseTemplate(`
    <h2 style="margin:0 0 16px;color:#18181b;font-size:20px;">100 Leads diesen Monat — stark! 🎉</h2>
    <p style="margin:0 0 24px;color:#52525b;font-size:15px;line-height:1.6;">
      Hallo ${name}, dein Funnel <strong>„${escapeHtml(funnelName)}“</strong> hat das
      Monatslimit deines Free-Plans erreicht. Gute Nachricht: <strong>Er sammelt
      weiter</strong> — alle neuen Leads werden gespeichert, sind aber bis zu einem
      Upgrade gesperrt. Mit Pro schaltest du sie rückwirkend frei.
    </p>
    <div style="text-align:center;margin:32px 0;">
      <a href="${upgradeLink}" style="display:inline-block;background:#6366f1;color:#ffffff;text-decoration:none;padding:14px 32px;border-radius:8px;font-weight:600;font-size:15px;">
        Leads freischalten — Pro für 49 €/Monat
      </a>
    </div>
  `);

  return sendEmail(email, `${funnelName}: Lead-Limit erreicht — dein Funnel sammelt weiter`, html);
}

/** Team-Einladung: Bestandsnutzer → Settings, Unbekannte → Registrierung. */
export async function sendTeamInviteEmail(
  email: string,
  teamName: string,
  inviterName: string,
  isExistingUser: boolean,
): Promise<boolean> {
  const link = isExistingUser ? `${APP_URL}/settings` : `${APP_URL}/register?invite=1`;
  const cta = isExistingUser ? "Team ansehen" : "Kostenlos registrieren & beitreten";

  const html = baseTemplate(`
    <h2 style="margin:0 0 16px;color:#18181b;font-size:20px;">Du wurdest in ein Team eingeladen</h2>
    <p style="margin:0 0 24px;color:#52525b;font-size:15px;line-height:1.6;">
      ${escapeHtml(inviterName)} hat dich zum Team <strong>„${escapeHtml(teamName)}“</strong>
      bei Trichterwerk eingeladen — dem Funnel-Builder aus Deutschland.
      ${isExistingUser ? "Melde dich an, um loszulegen." : "Erstelle einen kostenlosen Account mit dieser E-Mail-Adresse, dann wirst du dem Team automatisch zugeordnet."}
    </p>
    <div style="text-align:center;margin:32px 0;">
      <a href="${link}" style="display:inline-block;background:#6366f1;color:#ffffff;text-decoration:none;padding:14px 32px;border-radius:8px;font-weight:600;font-size:15px;">
        ${cta}
      </a>
    </div>
  `);

  return sendEmail(email, `Einladung ins Team „${teamName}“ bei Trichterwerk`, html);
}

// ============ FEHLERMELDUNGEN (Bug-Report-Widget) ============

/**
 * Meldet eine Fehlermeldung aus dem Produkt an das Betreiber-Postfach.
 *
 * Der Screenshot geht als Anhang mit, damit das Problem ohne Login sichtbar ist.
 * Das bedeutet: liegt auf dem Screenshot ein Kundendatensatz, landet er auch im
 * Postfach beim SMTP-Anbieter. Deshalb maskiert das Widget Lead-Daten vor der
 * Aufnahme (client/src/lib/screenshot.ts) und die Datenschutzerklaerung nennt
 * den Versandweg. Reply-To ist der Melder, damit eine Antwort direkt ankommt.
 */
export async function sendBugReportNotification(report: {
  id: number;
  description: string;
  pageUrl: string;
  userAgent?: string | null;
  viewport?: string | null;
  clientErrors?: string | null;
  reporterEmail: string;
  reporterName?: string | null;
  plan: string;
  screenshot?: { filename: string; content: Buffer; contentType: string } | null;
  attachment?: { filename: string; content: Buffer; contentType: string } | null;
}): Promise<boolean> {
  const adminLink = `${APP_URL}/admin#bug-${report.id}`;
  const row = (label: string, value: string) =>
    `<tr><td style="padding:8px 12px;color:#52525b;font-size:14px;border-bottom:1px solid #f4f4f5;white-space:nowrap;"><strong>${label}:</strong></td><td style="padding:8px 12px;color:#18181b;font-size:14px;border-bottom:1px solid #f4f4f5;word-break:break-word;">${value}</td></tr>`;

  const rows = [
    row("Melder", `${escapeHtml(report.reporterName || report.reporterEmail)} (${escapeHtml(report.reporterEmail)})`),
    row("Plan", escapeHtml(report.plan)),
    row("Seite", escapeHtml(report.pageUrl)),
    report.viewport ? row("Fenster", escapeHtml(report.viewport)) : "",
    report.userAgent ? row("Browser", escapeHtml(report.userAgent)) : "",
  ].filter(Boolean).join("");

  const attachments = [report.screenshot, report.attachment].filter(
    (file): file is { filename: string; content: Buffer; contentType: string } => !!file,
  );

  const html = baseTemplate(`
    <h2 style="margin:0 0 16px;color:#18181b;font-size:20px;">Neue Fehlermeldung #${report.id}</h2>
    <div style="margin:0 0 24px;padding:16px;background:#fef2f2;border-left:4px solid #ef4444;border-radius:6px;color:#18181b;font-size:15px;line-height:1.6;white-space:pre-wrap;">${escapeHtml(report.description)}</div>
    <table style="width:100%;border-collapse:collapse;background:#f9fafb;border-radius:8px;overflow:hidden;margin:0 0 24px;">
      ${rows}
    </table>
    ${attachments.length
      ? `<p style="margin:0 0 24px;color:#52525b;font-size:14px;">Screenshot und Anhang liegen dieser E-Mail bei.</p>`
      : `<p style="margin:0 0 24px;color:#52525b;font-size:14px;">Zu dieser Meldung wurde kein Bild übermittelt.</p>`}
    ${report.clientErrors
      ? `<p style="margin:0 0 8px;color:#52525b;font-size:13px;"><strong>Zuletzt protokollierte Browser-Fehler:</strong></p>
         <pre style="margin:0 0 24px;padding:12px;background:#18181b;color:#e4e4e7;border-radius:6px;font-size:12px;line-height:1.5;white-space:pre-wrap;word-break:break-word;">${escapeHtml(report.clientErrors)}</pre>`
      : ""}
    <div style="text-align:center;margin:32px 0;">
      <a href="${adminLink}" style="display:inline-block;background:#6366f1;color:#ffffff;text-decoration:none;padding:14px 32px;border-radius:8px;font-weight:600;font-size:15px;">
        Im Admin-Bereich öffnen
      </a>
    </div>
  `);

  const subjectPage = report.pageUrl.slice(0, 60);
  return sendEmail(BUG_REPORT_TO, `Fehlermeldung #${report.id} von ${report.reporterEmail} (${subjectPage})`, html, {
    replyTo: report.reporterEmail,
    attachments,
  });
}

// ============ WOCHENBERICHT KUNDENBEREICH (server/workspace-reports.ts) ============

export interface WorkspaceWeeklyReportMail {
  workspaceId: number;
  workspaceName: string;
  week: { start: Date; end: Date; key: string };
  total: number;
  previousTotal: number;
  visits: number;
  open: number;
  stale: number;
  funnels: { name: string; leads: number; visits: number }[];
  wording: { singular: string; plural: string };
}

const berlinDate = new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric" });

/** Nur Kennzahlen, keine Kontaktdaten: Der Bericht kann weitergeleitet werden. */
export async function sendWorkspaceWeeklyReportEmail(recipient: string, report: WorkspaceWeeklyReportMail): Promise<boolean> {
  const period = `${berlinDate.format(report.week.start)} bis ${berlinDate.format(new Date(report.week.end.getTime() - 1))}`;
  const plural = escapeHtml(report.wording.plural);
  const rate = report.visits > 0 ? `${((report.total / report.visits) * 100).toLocaleString("de-DE", { maximumFractionDigits: 1 })} %` : "–";
  const trend = report.total === report.previousTotal ? "genauso viele wie in der Vorwoche"
    : `Vorwoche: ${report.previousTotal}`;
  const tile = (value: string, label: string) =>
    `<td style="padding:12px;text-align:center;background:#f9fafb;border-radius:8px;"><div style="font-size:24px;font-weight:700;color:#18181b;">${value}</div><div style="font-size:12px;color:#52525b;">${label}</div></td>`;
  const cell = "padding:8px 12px;font-size:14px;border-bottom:1px solid #f4f4f5;";
  const funnelRows = report.funnels.map((funnel) =>
    `<tr><td style="${cell}color:#18181b;">${escapeHtml(funnel.name)}</td><td style="${cell}text-align:right;">${funnel.leads}</td><td style="${cell}text-align:right;">${funnel.visits}</td></tr>`).join("");
  const staleHint = report.stale > 0
    ? `<p style="margin:0 0 24px;padding:12px 16px;background:#fef3c7;border-radius:8px;color:#92400e;font-size:14px;line-height:1.5;"><strong>${report.stale} ${report.stale === 1 ? escapeHtml(report.wording.singular) : plural}</strong> ${report.stale === 1 ? "wartet" : "warten"} seit mehr als zwei Tagen in der Spalte „Neu“. Eine schnelle Rückmeldung erhöht die Chance auf einen Auftrag deutlich.</p>`
    : "";

  const html = baseTemplate(`
    <h2 style="margin:0 0 8px;color:#18181b;font-size:20px;">Wochenbericht: ${escapeHtml(report.workspaceName)}</h2>
    <p style="margin:0 0 24px;color:#52525b;font-size:14px;">${period}</p>
    <table style="width:100%;border-collapse:separate;border-spacing:8px 0;margin:0 0 8px;"><tr>
      ${tile(String(report.total), `neue ${plural}`)}${tile(String(report.visits), "Besuche")}${tile(rate, "Abschlussquote")}
    </tr></table>
    <p style="margin:0 0 24px;color:#52525b;font-size:13px;text-align:center;">${trend} · aktuell offen in „Neu“: ${report.open}</p>
    ${staleHint}
    <table style="width:100%;border-collapse:collapse;background:#ffffff;margin:0 0 24px;">
      <tr><th style="${cell}text-align:left;color:#52525b;">Funnel</th><th style="${cell}text-align:right;color:#52525b;">${plural}</th><th style="${cell}text-align:right;color:#52525b;">Besuche</th></tr>
      ${funnelRows}
    </table>
    <div style="text-align:center;margin:32px 0;">
      <a href="${APP_URL}/workspaces/${report.workspaceId}" style="display:inline-block;background:#6366f1;color:#ffffff;text-decoration:none;padding:14px 32px;border-radius:8px;font-weight:600;font-size:15px;">
        Kundenbereich öffnen
      </a>
    </div>
    <p style="margin:0;color:#a1a1aa;font-size:12px;line-height:1.5;">Besuche zählt Trichterwerk ohne Cookies je Aufruf des Funnels. Den Wochenbericht kannst du im Kundenbereich unter „Meine Benachrichtigungen“ abbestellen.</p>
  `);
  const subject = `Wochenbericht ${report.workspaceName}: ${report.total} neue ${report.wording.plural}`.replace(/[\r\n]+/g, " ").slice(0, 200);
  return sendEmail(recipient, subject, html);
}
