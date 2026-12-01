import { once } from "node:events";
import { promises as fs } from "node:fs";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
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
  const leadRows = await db.select().from(leads).where(eq(leads.userId, userId)).orderBy(asc(leads.id));
  // Wie in der Anwendung: Im Free-Plan sind Kontaktdaten über dem Monatslimit ausgeblendet.
  const locked = getUserPlan(user) === "free" ? computeLockedLeadIds(leadRows) : new Set<number>();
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
  const funnelName = new Map(funnelRows.map((f) => [f.id, f.name]));
  const leadsOut = leadRows.map((lead) => {
    const hidden = locked.has(lead.id);
    return {
      id: lead.id,
      uuid: lead.uuid,
      funnelId: lead.funnelId,
      funnelName: funnelName.get(lead.funnelId) ?? null,
      createdAt: lead.createdAt.toISOString(),
      name: hidden ? null : lead.name,
      email: hidden ? null : lead.email,
      phone: hidden ? null : lead.phone,
      company: hidden ? null : lead.company,
      message: hidden ? null : lead.message,
      answers: hidden ? null : lead.answers,
      status: lead.status,
      stageId: lead.stageId,
      closedAt: lead.closedAt?.toISOString() ?? null,
      source: lead.source,
      marketingConsent: lead.marketingConsent,
      consentAt: lead.consentAt?.toISOString() ?? null,
      restricted: hidden,
    };
  });

  return {
    manifest: {
      format: EXPORT_FORMAT,
      version: EXPORT_VERSION,
      exportedAt: new Date().toISOString(),
      account: { email: user.email, username: user.username, displayName: user.displayName, plan: getUserPlan(user) },
      counts: { funnels: funnelsOut.length, leads: leadsOut.length, media: fileRows.length, brandStyles: styles.length, pageTemplates: templates.length },
    },
    funnels: funnelsOut,
    leads: leadsOut,
    files: fileRows.map((f) => f.filename),
    media: mediaRows.map((m) => ({ ...m, archivedAt: m.archivedAt?.toISOString() ?? null })),
    brandStyles: styles.map(({ name, theme, archivedAt }) => ({ name, theme, archivedAt: archivedAt?.toISOString() ?? null })),
    pageTemplates: templates.map(({ name, kind, content, archivedAt }) => ({ name, kind, content, archivedAt: archivedAt?.toISOString() ?? null })),
  };
}

/**
 * Schreibt den Export als ZIP in `out` (gestreamt, Medien unkomprimiert).
 * Fehlende Dateien werden übersprungen und im Manifest vermerkt.
 */
export async function streamAccountExport(userId: number, out: NodeJS.WritableStream, options: { root?: string } = {}) {
  const data = await collectAccountExport(userId);
  const root = options.root ?? process.cwd();
  const zip = new Zip();
  const finished = new Promise<void>((resolve, reject) => {
    zip.ondata = (err, chunk, final) => {
      if (err) return reject(err);
      out.write(Buffer.from(chunk));
      if (final) resolve();
    };
  });
  const drain = async () => {
    const stream = out as NodeJS.WritableStream & { writableNeedDrain?: boolean };
    if (stream.writableNeedDrain) await once(stream as unknown as NodeJS.EventEmitter, "drain");
  };
  const addText = (path: string, text: string) => {
    const file = new ZipDeflate(path, { level: 6 });
    zip.add(file);
    file.push(strToU8(text), true);
  };

  const missing: string[] = [];
  addText("LIESMICH.txt", EXPORT_README);
  for (const funnel of data.funnels) {
    addText(`funnels/${funnel.id}-${safeName(funnel.slug || funnel.name, "funnel")}.json`, JSON.stringify(funnel, null, 2));
  }
  addText("leads/leads.json", JSON.stringify(data.leads, null, 2));
  for (const funnel of data.funnels) {
    const rows = data.leads.filter((lead) => lead.funnelId === funnel.id);
    if (!rows.length) continue;
    const csv = [csvRow(LEAD_CSV_HEADER), ...rows.map((lead) => csvRow([
      lead.id, lead.createdAt, funnel.name, lead.name, lead.email, lead.phone, lead.company, lead.message,
      lead.status, lead.source, lead.marketingConsent ? "ja" : "nein", lead.restricted ? "ja" : "nein", lead.answers,
    ]))].join("\r\n");
    // BOM, damit Excel UTF-8 erkennt.
    addText(`leads/${funnel.id}-${safeName(funnel.slug || funnel.name, "funnel")}.csv`, `﻿${csv}\r\n`);
  }
  addText("media/media.json", JSON.stringify(data.media, null, 2));
  addText("bibliothek/markenstile.json", JSON.stringify(data.brandStyles, null, 2));
  addText("bibliothek/seitenvorlagen.json", JSON.stringify(data.pageTemplates, null, 2));
  await drain();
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
  addText("manifest.json", JSON.stringify({ ...data.manifest, missingFiles: missing }, null, 2));
  zip.end();
  await finished;
  return { counts: data.manifest.counts, missing };
}
