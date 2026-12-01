import { randomUUID } from "node:crypto";
import path from "node:path";
import { promises as fs } from "node:fs";
import sharp from "sharp";
import { unzipSync, strFromU8 } from "fflate";
import { and, eq } from "drizzle-orm";
import { insertFunnelSchema, MAX_AUDIO_UPLOAD_BYTES, MAX_IMAGE_UPLOAD_BYTES, ownedUploads } from "@shared/schema";
import {
  exportManifestSchema, IMPORT_AUDIO_EXTENSIONS, IMPORT_IMAGE_EXTENSIONS, IMPORT_LIMITS, type ImportResult,
} from "@shared/account-export";
import { collectUploadFilenames, rewriteUploadRefs, themeForRecipient } from "@shared/funnel-handover";
import { storage } from "./storage";
import { db } from "./db";
import { accountFilePath, withOwnedUpload } from "./account-files";
import { registerMediaAsset } from "./builder-library";

export class ImportError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = "ImportError";
  }
}

const FUNNEL_PATH = /^funnels\/[A-Za-z0-9._-]{1,120}\.json$/;
const MEDIA_PATH = /^media\/([A-Za-z0-9][A-Za-z0-9._-]{0,254})$/;

/** Nur erwartete Pfade und Größen entpacken; alles andere bleibt komprimiert liegen. */
function readArchive(buffer: Uint8Array) {
  let entries = 0;
  try {
    return unzipSync(buffer, {
      filter: (file) => {
        if (++entries > IMPORT_LIMITS.funnels + IMPORT_LIMITS.mediaFiles + 20) throw new ImportError(400, "Das Archiv enthält zu viele Dateien.");
        if (file.name === "manifest.json" || FUNNEL_PATH.test(file.name)) return file.originalSize <= IMPORT_LIMITS.jsonBytes;
        const media = MEDIA_PATH.exec(file.name);
        if (!media || media[1].includes("..")) return false;
        const ext = path.extname(media[1]).toLowerCase();
        if (IMPORT_IMAGE_EXTENSIONS.has(ext)) return file.originalSize <= MAX_IMAGE_UPLOAD_BYTES;
        if (IMPORT_AUDIO_EXTENSIONS.has(ext)) return file.originalSize <= MAX_AUDIO_UPLOAD_BYTES;
        return false;
      },
    });
  } catch (error) {
    if (error instanceof ImportError) throw error;
    throw new ImportError(400, "Die Datei ist kein gültiges ZIP-Archiv.");
  }
}

function parseJson(bytes: Uint8Array, limit: number): unknown {
  if (bytes.length > limit) throw new ImportError(400, "Eine Datei im Archiv ist zu groß.");
  try {
    return JSON.parse(strFromU8(bytes));
  } catch {
    throw new ImportError(400, "Das Archiv enthält eine beschädigte JSON-Datei.");
  }
}

/**
 * Spielt Funnels samt referenzierter Medien aus einem Trichterwerk-Export als
 * Entwürfe ein. Bilder werden neu kodiert (WebP, max. 1200 px) und wie Uploads
 * dem Konto zugeordnet; Leads, Domains, Integrationen und Rechtslinks werden
 * bewusst nicht übernommen.
 */
export async function importAccountExport(userId: number, archive: Uint8Array, options: { root?: string } = {}): Promise<ImportResult> {
  if (archive.length > IMPORT_LIMITS.zipBytes) throw new ImportError(413, "Das Archiv ist zu groß.");
  const files = readArchive(archive);
  if (!files["manifest.json"]) throw new ImportError(400, "Das ist kein Trichterwerk-Export (manifest.json fehlt).");
  if (!exportManifestSchema.safeParse(parseJson(files["manifest.json"], IMPORT_LIMITS.jsonBytes)).success) {
    throw new ImportError(400, "Dieses Exportformat wird nicht unterstützt.");
  }
  const funnelFiles = Object.keys(files).filter((name) => FUNNEL_PATH.test(name)).sort();
  if (!funnelFiles.length) throw new ImportError(400, "Das Archiv enthält keine Funnels.");
  if (funnelFiles.length > IMPORT_LIMITS.funnels) throw new ImportError(400, `Höchstens ${IMPORT_LIMITS.funnels} Funnels pro Import.`);

  const skipped: string[] = [];
  const parsed: { name: string; value: ReturnType<typeof insertFunnelSchema.parse> }[] = [];
  for (const name of funnelFiles) {
    const raw = parseJson(files[name], IMPORT_LIMITS.jsonBytes) as Record<string, unknown>;
    const result = insertFunnelSchema.safeParse({
      documentVersion: raw.documentVersion, name: raw.name, description: raw.description ?? undefined,
      pages: raw.pages, theme: raw.theme,
    });
    if (!result.success) {
      skipped.push(`${name}: ungültiger Funnel`);
      continue;
    }
    parsed.push({ name, value: result.data });
  }

  const root = options.root ?? process.cwd();
  const renamed = new Map<string, string>();
  let media = 0;
  const referenced = collectUploadFilenames(parsed.map((p) => [p.value.pages, p.value.theme]));
  for (const original of Array.from(referenced)) {
    const bytes = files[`media/${original}`];
    if (!bytes) continue;
    if (media >= IMPORT_LIMITS.mediaFiles) {
      skipped.push(`media/${original}: Grenze von ${IMPORT_LIMITS.mediaFiles} Dateien erreicht`);
      continue;
    }
    const ext = path.extname(original).toLowerCase();
    const target = `${randomUUID()}${IMPORT_IMAGE_EXTENSIONS.has(ext) ? ".webp" : ext}`;
    try {
      if (IMPORT_IMAGE_EXTENSIONS.has(ext)) {
        // Neu kodieren wie beim Upload: entfernt Fremdinhalte und Metadaten.
        await withOwnedUpload(userId, "public", target, async (tx) => {
          const info = await sharp(Buffer.from(bytes)).resize({ width: 1200, withoutEnlargement: true }).webp({ quality: 80 })
            .toFile(accountFilePath(root, "public", target));
          await registerMediaAsset(userId, { filename: target, originalName: original, bytes: info.size, width: info.width, height: info.height }, tx);
        });
        renamed.set(original, target);
        media++;
      } else if (IMPORT_AUDIO_EXTENSIONS.has(ext)) {
        await withOwnedUpload(userId, "public", target, () => fs.writeFile(accountFilePath(root, "public", target), bytes));
        renamed.set(original, target);
        media++;
      }
    } catch (error) {
      // Vorab reservierte Zuordnung und evtl. Teildatei wieder entfernen.
      await fs.unlink(accountFilePath(root, "public", target)).catch(() => undefined);
      await db.delete(ownedUploads).where(and(eq(ownedUploads.filename, target), eq(ownedUploads.userId, userId))).catch(() => undefined);
      if (error instanceof ImportError) throw error;
      skipped.push(`media/${original}: Datei konnte nicht gelesen werden`);
    }
  }

  let created = 0;
  for (const { value } of parsed) {
    await storage.createFunnel({
      documentVersion: value.documentVersion,
      name: value.name.slice(0, 200),
      description: value.description,
      pages: rewriteUploadRefs(value.pages, renamed),
      theme: rewriteUploadRefs(themeForRecipient(value.theme as unknown as Record<string, unknown>), renamed) as unknown as typeof value.theme,
      status: "draft",
    }, userId);
    created++;
  }
  return { funnels: created, media, skipped };
}
