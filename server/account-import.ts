import { randomUUID } from "node:crypto";
import path from "node:path";
import { promises as fs } from "node:fs";
import sharp from "sharp";
import { and, eq } from "drizzle-orm";
import {
  insertFunnelSchema, MAX_AUDIO_UPLOAD_BYTES, MAX_IMAGE_UPLOAD_BYTES, mediaAssets, ownedUploads,
} from "@shared/schema";
import {
  exportManifestSchema, IMPORT_AUDIO_EXTENSIONS, IMPORT_IMAGE_EXTENSIONS, IMPORT_LIMITS, type ImportResult,
} from "@shared/account-export";
import { collectUploadFilenames, rewriteUploadRefs, themeForRecipient } from "@shared/funnel-handover";
import { storage } from "./storage";
import { db } from "./db";
import { accountFilePath, withOwnedUpload } from "./account-files";
import { registerMediaAsset } from "./builder-library";
import { listZipEntries, readZipEntry, ZipFormatError, ZipLimitError, type ZipEntry } from "./zip-reader";

export class ImportError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = "ImportError";
  }
}

const FUNNEL_PATH = /^funnels\/[A-Za-z0-9._-]{1,120}\.json$/;
const MEDIA_PATH = /^media\/([A-Za-z0-9][A-Za-z0-9._-]{0,254})$/;
/** Obergrenze für alle tatsächlich entpackten Bytes eines Imports. */
const TOTAL_UNPACKED_BYTES = 300 * 1024 * 1024;
/** Höchstens so viele Importe gleichzeitig auf dem Server (Speicher, CPU). */
const MAX_PARALLEL_IMPORTS = 2;
let runningImports = 0;

type ParsedFunnel = ReturnType<typeof insertFunnelSchema.parse>;

/**
 * Spielt Funnels samt referenzierter Medien aus einem Trichterwerk-Export als
 * Entwürfe ein. Ganz oder gar nicht: Scheitert ein Schritt, werden bereits
 * kopierte Medien wieder entfernt und kein Funnel angelegt. Bilder werden neu
 * kodiert (WebP, max. 1200 px); Leads, Domains, Integrationen und Rechtslinks
 * werden bewusst nicht übernommen.
 */
export async function importAccountExport(userId: number, archive: Buffer, options: { root?: string } = {}): Promise<ImportResult> {
  if (archive.length > IMPORT_LIMITS.zipBytes) throw new ImportError(413, "Das Archiv ist zu groß.");
  if (runningImports >= MAX_PARALLEL_IMPORTS) throw new ImportError(429, "Gerade laufen viele Importe. Bitte versuche es in einer Minute erneut.");
  runningImports++;
  try {
    return await runImport(userId, archive, options.root ?? process.cwd());
  } catch (error) {
    if (error instanceof ZipLimitError) throw new ImportError(400, error.message);
    if (error instanceof ZipFormatError) throw new ImportError(400, error.message);
    throw error;
  } finally {
    runningImports--;
  }
}

async function runImport(userId: number, archive: Buffer, root: string): Promise<ImportResult> {
  const entries = listZipEntries(archive);
  const byName = new Map<string, ZipEntry>();
  for (const entry of entries) byName.set(entry.name, entry);
  let unpacked = 0;
  const read = async (entry: ZipEntry, limit: number) => {
    const remaining = TOTAL_UNPACKED_BYTES - unpacked;
    if (remaining <= 0) throw new ZipLimitError("Das Archiv ist entpackt zu groß.");
    const data = await readZipEntry(archive, entry, Math.min(limit, remaining));
    unpacked += data.length;
    return data;
  };
  const readJson = async (entry: ZipEntry): Promise<unknown> => {
    const data = await read(entry, IMPORT_LIMITS.jsonBytes);
    try {
      return JSON.parse(data.toString("utf8"));
    } catch {
      throw new ImportError(400, "Das Archiv enthält eine beschädigte JSON-Datei.");
    }
  };

  const manifestEntry = byName.get("manifest.json");
  if (!manifestEntry) throw new ImportError(400, "Das ist kein Trichterwerk-Export (manifest.json fehlt).");
  if (!exportManifestSchema.safeParse(await readJson(manifestEntry)).success) {
    throw new ImportError(400, "Dieses Exportformat wird nicht unterstützt.");
  }
  const funnelEntries = entries.filter((e) => FUNNEL_PATH.test(e.name)).sort((a, b) => a.name.localeCompare(b.name));
  if (!funnelEntries.length) throw new ImportError(400, "Das Archiv enthält keine Funnels.");
  if (funnelEntries.length > IMPORT_LIMITS.funnels) throw new ImportError(400, `Höchstens ${IMPORT_LIMITS.funnels} Funnels pro Import.`);

  const skipped: string[] = [];
  const parsed: ParsedFunnel[] = [];
  for (const entry of funnelEntries) {
    const raw = await readJson(entry);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      skipped.push(`${entry.name}: ungültiger Funnel`);
      continue;
    }
    const value = raw as Record<string, unknown>;
    const result = insertFunnelSchema.safeParse({
      documentVersion: value.documentVersion, name: value.name, description: value.description ?? undefined,
      pages: value.pages, theme: value.theme,
    });
    if (result.success) parsed.push(result.data);
    else skipped.push(`${entry.name}: ungültiger Funnel`);
  }

  // Nur Medien entpacken, auf die importierte Funnels tatsächlich verweisen.
  const referenced = Array.from(collectUploadFilenames(parsed.map((p) => [p.pages, p.theme]))).sort();
  const renamed = new Map<string, string>();
  const copied: string[] = [];
  const discardCopies = async () => {
    for (const target of copied) {
      try {
        await fs.unlink(accountFilePath(root, "public", target));
      } catch (error) {
        // Datei noch da (z. B. Rechteproblem): Zuordnung behalten, sonst blockiert sie Deploys.
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") continue;
      }
      await db.delete(mediaAssets).where(and(eq(mediaAssets.userId, userId), eq(mediaAssets.filename, target)));
      await db.delete(ownedUploads).where(and(eq(ownedUploads.userId, userId), eq(ownedUploads.filename, target)));
    }
  };

  try {
    for (const original of referenced) {
      const entry = byName.get(`media/${original}`);
      if (!entry || !MEDIA_PATH.test(entry.name)) continue;
      if (copied.length >= IMPORT_LIMITS.mediaFiles) {
        skipped.push(`media/${original}: Grenze von ${IMPORT_LIMITS.mediaFiles} Dateien erreicht`);
        continue;
      }
      const ext = path.extname(original).toLowerCase();
      const isImage = IMPORT_IMAGE_EXTENSIONS.has(ext);
      if (!isImage && !IMPORT_AUDIO_EXTENSIONS.has(ext)) continue;
      const bytes = await read(entry, isImage ? MAX_IMAGE_UPLOAD_BYTES : MAX_AUDIO_UPLOAD_BYTES);
      let image: sharp.Sharp | null = null;
      if (isImage) {
        try {
          // Vorab prüfen: nur echte Bilder werden gespeichert.
          await sharp(bytes).metadata();
          image = sharp(bytes).resize({ width: 1200, withoutEnlargement: true }).webp({ quality: 80 });
        } catch {
          skipped.push(`media/${original}: Datei konnte nicht gelesen werden`);
          continue;
        }
      }
      const target = `${randomUUID()}${isImage ? ".webp" : ext}`;
      copied.push(target);
      await withOwnedUpload(userId, "public", target, async (tx) => {
        if (image) {
          const info = await image.toFile(accountFilePath(root, "public", target));
          await registerMediaAsset(userId, { filename: target, originalName: original, bytes: info.size, width: info.width, height: info.height }, tx);
        } else {
          await fs.writeFile(accountFilePath(root, "public", target), bytes);
        }
      });
      renamed.set(original, target);
    }

    // Alle Funnels in einer Transaktion: ganz oder gar nicht, keine Dubletten bei Wiederholung.
    await db.transaction(async (tx) => {
      for (const value of parsed) {
        await storage.createFunnel({
          documentVersion: value.documentVersion,
          name: value.name.slice(0, 200),
          description: value.description,
          pages: rewriteUploadRefs(value.pages, renamed),
          theme: rewriteUploadRefs(themeForRecipient(value.theme as unknown as Record<string, unknown>), renamed) as unknown as typeof value.theme,
          status: "draft",
        }, userId, tx);
      }
    });
  } catch (error) {
    await discardCopies().catch(() => undefined);
    throw error;
  }
  return { funnels: parsed.length, media: renamed.size, skipped };
}
