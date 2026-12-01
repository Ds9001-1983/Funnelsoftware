import { once } from "node:events";
import { promises as fs } from "node:fs";
import { and, asc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { Zip, ZipDeflate, ZipPassThrough, strToU8 } from "fflate";
import {
  brandStyles, contentTemplates, domains, funnelRecruitingConfigs, funnels, leads, mediaAssets, mediaFolders,
  ownedUploads, recruitingMailRules, users,
} from "@shared/schema";
import {
  csvRow, EXPORT_FORMAT, EXPORT_README, EXPORT_VERSION, LEAD_CSV_HEADER, safeName,
} from "@shared/account-export";
import { db } from "./db";
import { getUserPlan } from "./auth";
import { computeLockedLeadIds } from "./lead-limits";
import { accountFilePath } from "./account-files";

type FunnelRow = typeof funnels.$inferSelect;

/**
 * Funnel als offenes JSON. Bewusst als Positivliste aufgebaut: Geheimnisse wie
 * webhookSecret und metaCapiToken verlassen den Server nie.
 */
export function funnelExport(row: FunnelRow, extra: {
  domains: { hostname: string; verified: boolean }[];
  recruiting: { stages: unknown; mailRules: unknown[] } | null;
}) {
  return {
    id: row.id,
    uuid: row.uuid,
    name: row.name,
    description: row.description,
    slug: row.slug,
    status: row.status,
    documentVersion: row.documentVersion,
    pages: row.pages,
    theme: row.theme,
    abTests: row.abTests,
    settings: {
      impressumUrl: row.impressumUrl,
      datenschutzUrl: row.datenschutzUrl,
      ogImageUrl: row.ogImageUrl,
      gtmId: row.gtmId,
      metaPixelId: row.metaPixelId,
      capiEnabled: row.capiEnabled,
      webhookUrl: row.webhookUrl,
      webhookEnabled: row.webhookEnabled,
    },
    domains: extra.domains,
    recruiting: extra.recruiting,
    statistics: { views: row.views, leads: row.leads },
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Sammelt alle exportierbaren Daten eines Kontos (ohne Dateiinhalte). */
export async function collectAccountExport(userId: number) {
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  if (!user) throw new Error("Konto nicht gefunden");
  const funnelRows = await db.select().from(funnels)
    .where(and(eq(funnels.userId, userId), isNull(funnels.deletedAt))).orderBy(asc(funnels.id));
  const funnelIds = funnelRows.map((f) => f.id);
  const domainRows = funnelIds.length
    ? await db.select({ funnelId: domains.funnelId, hostname: domains.hostname, verified: domains.verified }).from(domains).where(inArray(domains.funnelId, funnelIds))
    : [];
  const recruitingRows = funnelIds.length
    ? await db.select().from(funnelRecruitingConfigs).where(inArray(funnelRecruitingConfigs.funnelId, funnelIds))
    : [];
  const ruleRows = funnelIds.length
    ? await db.select().from(recruitingMailRules).where(inArray(recruitingMailRules.funnelId, funnelIds))
    : [];
  // Wie in der Anwendung: Im Free-Plan sind Kontaktdaten über dem Monatslimit ausgeblendet.
  // Für die Berechnung genügen ID und Datum; die Leads selbst werden später seitenweise gestreamt.
  const leadKeys = await db.select({ id: leads.id, createdAt: leads.createdAt }).from(leads).where(eq(leads.userId, userId));
  const locked = getUserPlan(user) === "free" ? computeLockedLeadIds(leadKeys) : new Set<number>();
  const fileRows = await db.select({ filename: ownedUploads.filename }).from(ownedUploads)
    .where(and(eq(ownedUploads.userId, userId), eq(ownedUploads.area, "public"))).orderBy(asc(ownedUploads.filename));
  const mediaRows = await db.select({
    filename: mediaAssets.filename, originalName: mediaAssets.originalName, name: mediaAssets.name,
    mimeType: mediaAssets.mimeType, bytes: mediaAssets.bytes, width: mediaAssets.width, height: mediaAssets.height,
    folder: mediaFolders.name, archivedAt: mediaAssets.archivedAt,
  }).from(mediaAssets).leftJoin(mediaFolders, eq(mediaFolders.id, mediaAssets.folderId)).where(eq(mediaAssets.userId, userId));
  const styles = await db.select().from(brandStyles).where(eq(brandStyles.userId, userId));
  const templates = await db.select().from(contentTemplates).where(eq(contentTemplates.userId, userId));

  const funnelsOut = funnelRows.map((row) => funnelExport(row, {
    domains: domainRows.filter((d) => d.funnelId === row.id).map(({ hostname, verified }) => ({ hostname, verified })),
    recruiting: (() => {
      const config = recruitingRows.find((r) => r.funnelId === row.id);
      const rules = ruleRows.filter((r) => r.funnelId === row.id).map(({ ruleKey, trigger, stageId, subject, body, senderName, enabled }) => ({
        ruleKey, trigger, stageId, subject, body, senderName, enabled,
      }));
      return config || rules.length ? { stages: config?.stages ?? null, mailRules: rules } : null;
    })(),
  }));
  return {
    manifest: {
      format: EXPORT_FORMAT,
      version: EXPORT_VERSION,
      exportedAt: new Date().toISOString(),
      account: { email: user.email, username: user.username, displayName: user.displayName, plan: getUserPlan(user) },
      counts: { funnels: funnelsOut.length, leads: leadKeys.length, media: fileRows.length, brandStyles: styles.length, pageTemplates: templates.length },
    },
    funnels: funnelsOut,
    locked,
    files: fileRows.map((f) => f.filename),
    media: mediaRows.map((m) => ({ ...m, archivedAt: m.archivedAt?.toISOString() ?? null })),
    brandStyles: styles.map(({ name, theme, archivedAt }) => ({ name, theme, archivedAt: archivedAt?.toISOString() ?? null })),
    pageTemplates: templates.map(({ name, kind, content, archivedAt }) => ({ name, kind, content, archivedAt: archivedAt?.toISOString() ?? null })),
  };
}

type LeadRow = typeof leads.$inferSelect;
const LEAD_PAGE = 2000;

/** Lead als offenes JSON; im Free-Plan über dem Limit ohne Kontakt- und Antwortdaten. */
export function leadExport(lead: LeadRow, funnelName: string | null, hidden: boolean) {
  return {
    id: lead.id,
    uuid: lead.uuid,
    funnelId: lead.funnelId,
    funnelName,
    createdAt: lead.createdAt.toISOString(),
    name: hidden ? null : lead.name,
    email: hidden ? null : lead.email,
    phone: hidden ? null : lead.phone,
    company: hidden ? null : lead.company,
    message: hidden ? null : lead.message,
    answers: hidden ? null : lead.answers,
    // Beschriftungen von Fragen und Optionen zum Zeitpunkt der Antwort: macht `answers` lesbar.
    answerSnapshot: hidden ? null : lead.answerSnapshot,
    status: lead.status,
    stageId: lead.stageId,
    closedAt: lead.closedAt?.toISOString() ?? null,
    source: lead.source,
    marketingConsent: lead.marketingConsent,
    consentAt: lead.consentAt?.toISOString() ?? null,
    consentVersion: lead.consentVersion,
    restricted: hidden,
  };
}

/** Leads seitenweise nach ID, optional für einen Funnel. */
async function* leadPages(userId: number, funnelId?: number) {
  let last = 0;
  for (;;) {
    const page = await db.select().from(leads)
      .where(and(eq(leads.userId, userId), funnelId ? eq(leads.funnelId, funnelId) : sql`true`, gt(leads.id, last)))
      .orderBy(asc(leads.id)).limit(LEAD_PAGE);
    if (!page.length) return;
    yield page;
    last = page[page.length - 1].id;
    if (page.length < LEAD_PAGE) return;
  }
}

export class ExportBusyError extends Error {}
/** Höchstens so viele Exporte gleichzeitig auf dem Server. */
const MAX_PARALLEL_EXPORTS = 2;
let runningExports = 0;

/**
 * Schreibt den Export als ZIP in `out` (gestreamt, Medien unkomprimiert).
 * Fehlende Dateien werden übersprungen und im Manifest vermerkt.
 */
export async function streamAccountExport(userId: number, out: NodeJS.WritableStream, options: { root?: string } = {}) {
  if (runningExports >= MAX_PARALLEL_EXPORTS) throw new ExportBusyError("Gerade laufen viele Exporte.");
  runningExports++;
  try {
    return await writeExport(userId, out, options.root ?? process.cwd());
  } finally {
    runningExports--;
  }
}

async function writeExport(userId: number, out: NodeJS.WritableStream, root: string) {
  const data = await collectAccountExport(userId);
  const stream = out as NodeJS.WritableStream & { writableNeedDrain?: boolean; destroyed?: boolean };
  const zip = new Zip();
  const finished = new Promise<void>((resolve, reject) => {
    zip.ondata = (err, chunk, final) => {
      if (err) return reject(err);
      if (!stream.destroyed) out.write(Buffer.from(chunk));
      if (final) resolve();
    };
  });
  // Ein Fehler vor dem Ende darf nicht als unbehandelte Ablehnung den Prozess beenden.
  finished.catch(() => undefined);
  const aborted = () => new Error("Export abgebrochen: Verbindung geschlossen.");
  /** Gegendruck: auf „drain“ warten, aber nicht ewig, wenn die Verbindung abbricht. */
  const drain = async () => {
    if (stream.destroyed) throw aborted();
    if (!stream.writableNeedDrain) return;
    const emitter = stream as unknown as NodeJS.EventEmitter;
    await new Promise<void>((resolve, reject) => {
      const done = () => { cleanup(); resolve(); };
      const fail = () => { cleanup(); reject(aborted()); };
      const cleanup = () => {
        emitter.off("drain", done); emitter.off("close", fail); emitter.off("error", fail);
      };
      emitter.once("drain", done); emitter.once("close", fail); emitter.once("error", fail);
    });
  };
  const addText = async (path: string, text: string) => {
    const file = new ZipDeflate(path, { level: 6 });
    zip.add(file);
    file.push(strToU8(text), true);
    await drain();
  };

  const missing: string[] = [];
  await addText("LIESMICH.txt", EXPORT_README);
  for (const funnel of data.funnels) {
    await addText(`funnels/${funnel.id}-${safeName(funnel.slug || funnel.name, "funnel")}.json`, JSON.stringify(funnel, null, 2));
  }

  // leads/leads.json als gestreamtes JSON-Array.
  const funnelName = new Map(data.funnels.map((f) => [f.id, f.name]));
  const leadsJson = new ZipDeflate("leads/leads.json", { level: 6 });
  zip.add(leadsJson);
  leadsJson.push(strToU8("["));
  let first = true;
  for await (const page of leadPages(userId)) {
    const parts: string[] = [];
    for (const lead of page) {
      parts.push(`${first ? "" : ","}\n${JSON.stringify(leadExport(lead, funnelName.get(lead.funnelId) ?? null, data.locked.has(lead.id)))}`);
      first = false;
    }
    leadsJson.push(strToU8(parts.join("")));
    await drain();
  }
  leadsJson.push(strToU8("\n]\n"), true);
  await drain();

  // leads/<funnel>.csv je Funnel, ebenfalls seitenweise.
  for (const funnel of data.funnels) {
    let csv: ZipDeflate | null = null;
    for await (const page of leadPages(userId, funnel.id)) {
      if (!csv) {
        csv = new ZipDeflate(`leads/${funnel.id}-${safeName(funnel.slug || funnel.name, "funnel")}.csv`, { level: 6 });
        zip.add(csv);
        // BOM, damit Excel UTF-8 erkennt.
        csv.push(strToU8(`\uFEFF${csvRow(LEAD_CSV_HEADER)}\r\n`));
      }
      const rows = page.map((row) => {
        const lead = leadExport(row, funnel.name, data.locked.has(row.id));
        return csvRow([
          lead.id, lead.createdAt, funnel.name, lead.name, lead.email, lead.phone, lead.company, lead.message,
          lead.status, lead.source, lead.marketingConsent ? "ja" : "nein", lead.restricted ? "ja" : "nein", lead.answers,
        ]);
      });
      csv.push(strToU8(rows.join("\r\n") + "\r\n"));
      await drain();
    }
    if (csv) csv.push(new Uint8Array(0), true);
  }

  await addText("media/media.json", JSON.stringify(data.media, null, 2));
  await addText("bibliothek/markenstile.json", JSON.stringify(data.brandStyles, null, 2));
  await addText("bibliothek/seitenvorlagen.json", JSON.stringify(data.pageTemplates, null, 2));
  for (const filename of data.files) {
    let content: Buffer;
    try {
      content = await fs.readFile(accountFilePath(root, "public", filename));
    } catch {
      missing.push(filename);
      continue;
    }
    const file = new ZipPassThrough(`media/${filename}`);
    zip.add(file);
    file.push(content, true);
    await drain();
  }
  await addText("manifest.json", JSON.stringify({ ...data.manifest, missingFiles: missing }, null, 2));
  zip.end();
  await finished;
  return { counts: data.manifest.counts, missing };
}
