import { randomUUID } from "node:crypto";
import path from "node:path";
import { constants as fsConstants, promises as fs } from "node:fs";
import { and, asc, desc, eq, gt, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { funnelHandovers, funnels, mediaAssets, ownedUploads, users } from "@shared/schema";
import {
  collectUploadFilenames, handoverStatus, HANDOVER_VALID_DAYS, MAX_PENDING_HANDOVERS_PER_SENDER,
  rewriteUploadRefs, themeForRecipient,
  type IncomingFunnelHandover, type OutgoingFunnelHandover,
} from "@shared/funnel-handover";
import { documentVersionSchema } from "@shared/funnel-document";
import { db } from "./db";
import { storage } from "./storage";
import { accountFilePath, withOwnedUpload } from "./account-files";
import { registerMediaAsset } from "./builder-library";
import { accountErasurePending } from "./erasure-journal";

type Executor = Pick<typeof db, "select">;

export class HandoverError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
    this.name = "HandoverError";
  }
}

const missing = () => new HandoverError(404, "Übergabe nicht gefunden oder nicht mehr offen.");
/** Ein Annahmeversuch, der länger hängt (z. B. Absturz), darf erneut starten. */
const STALE_ACCEPT_MS = 10 * 60 * 1000;
/** Höchstens so viele neue Übergaben je Empfängeradresse in 24 Stunden, über alle Absender. */
const MAX_HANDOVERS_PER_RECIPIENT_PER_DAY = 5;
/** Beantwortete und abgelaufene Übergaben (inkl. Empfängeradresse) werden danach gelöscht. */
export const HANDOVER_RETENTION_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Hängende Annahme (Absturz zwischen Beanspruchen und Abschluss). */
const staleAccepting = (now: Date) => and(
  eq(funnelHandovers.status, "accepting"), lt(funnelHandovers.respondedAt, new Date(now.getTime() - STALE_ACCEPT_MS)),
);

/** Live-Konto mit bestätigter Adresse; `verifiedEmail` kommt aus der Sitzung, nie aus der Anfrage. */
async function verifiedUser(userId: number, verifiedEmail: string | null, executor: Executor = db) {
  const [user] = await executor.select({
    id: users.id, email: users.email, username: users.username, displayName: users.displayName, emailVerifiedAt: users.emailVerifiedAt,
    erasureKey: users.erasureKey, deletedAt: users.deletedAt,
  }).from(users).where(and(eq(users.id, userId), isNull(users.deletedAt)));
  if (!user || await accountErasurePending(user)) throw new HandoverError(401, "Nicht autorisiert");
  if (!user.emailVerifiedAt || !verifiedEmail || user.email.toLowerCase() !== verifiedEmail.toLowerCase()) {
    throw new HandoverError(403, "Bitte bestätige zuerst deine E-Mail-Adresse.", "EMAIL_NOT_VERIFIED");
  }
  return user;
}

function outgoing(row: typeof funnelHandovers.$inferSelect): OutgoingFunnelHandover {
  return {
    id: row.id,
    recipientEmail: row.recipientEmail,
    status: handoverStatus(row),
    createdAt: row.createdAt.toISOString(),
    respondedAt: row.respondedAt?.toISOString() ?? null,
    expiresAt: row.expiresAt.toISOString(),
  };
}

/** Legt eine Übergabe an. Liefert den Funnelnamen für die Benachrichtigung. */
export async function createFunnelHandover(senderId: number, verifiedEmail: string | null, funnelId: number, recipientEmail: string) {
  const sender = await verifiedUser(senderId, verifiedEmail);
  const email = recipientEmail.trim().toLowerCase();
  if (email === sender.email.toLowerCase()) {
    throw new HandoverError(400, "Das ist deine eigene Adresse. Für eine Kopie im eigenen Konto nutze „Duplizieren“.");
  }
  const funnel = await storage.getFunnel(funnelId, senderId);
  if (!funnel) throw new HandoverError(404, "Funnel nicht gefunden");
  if (funnel.moderationBlockedAt) throw new HandoverError(403, "Dieser Funnel wurde nach einer Meldung gesperrt und kann nicht übergeben werden.", "MODERATION_BLOCKED");
  const [{ open }] = await db.select({ open: sql<number>`count(*)::int` }).from(funnelHandovers).where(and(
    eq(funnelHandovers.senderId, senderId), inArray(funnelHandovers.status, ["pending", "accepting"]),
    gt(funnelHandovers.expiresAt, new Date()),
  ));
  if (open >= MAX_PENDING_HANDOVERS_PER_SENDER) {
    throw new HandoverError(429, `Du hast bereits ${MAX_PENDING_HANDOVERS_PER_SENDER} offene Übergaben. Ziehe alte zurück oder warte auf Antworten.`);
  }
  const now = new Date();
  // Schutz vor Spam an eine Adresse, auch über Zurückziehen und Neuanlegen hinweg.
  const [{ recent }] = await db.select({ recent: sql<number>`count(*)::int` }).from(funnelHandovers).where(and(
    eq(funnelHandovers.recipientEmail, email), gt(funnelHandovers.createdAt, new Date(now.getTime() - DAY_MS)),
  ));
  if (recent >= MAX_HANDOVERS_PER_RECIPIENT_PER_DAY) {
    throw new HandoverError(429, "An diese Adresse wurden heute schon mehrere Funnels übergeben. Bitte versuche es morgen erneut.");
  }
  const expiresAt = new Date(now.getTime() + HANDOVER_VALID_DAYS * DAY_MS);
  // Eine abgelaufene oder hängengebliebene Übergabe an dieselbe Adresse blockiert keine neue.
  await db.update(funnelHandovers).set({ status: "revoked", respondedAt: now }).where(and(
    eq(funnelHandovers.sourceFunnelId, funnelId), eq(funnelHandovers.recipientEmail, email),
    or(
      and(eq(funnelHandovers.status, "pending"), lt(funnelHandovers.expiresAt, now)),
      staleAccepting(now),
    ),
  ));
  try {
    const [row] = await db.insert(funnelHandovers).values({
      senderId, sourceFunnelId: funnelId, recipientEmail: email, expiresAt,
    }).returning();
    return { handover: outgoing(row), funnelName: funnel.name, senderName: sender.displayName || sender.username, senderEmail: sender.email };
  } catch (error) {
    if ((error as { code?: string }).code === "23505") {
      throw new HandoverError(409, "An diese Adresse ist für diesen Funnel bereits eine Übergabe offen.");
    }
    throw error;
  }
}

export async function listOutgoingHandovers(senderId: number, funnelId: number): Promise<OutgoingFunnelHandover[]> {
  const funnel = await storage.getFunnel(funnelId, senderId);
  if (!funnel) throw new HandoverError(404, "Funnel nicht gefunden");
  const rows = await db.select().from(funnelHandovers).where(and(
    eq(funnelHandovers.senderId, senderId), eq(funnelHandovers.sourceFunnelId, funnelId),
  )).orderBy(desc(funnelHandovers.createdAt)).limit(50);
  return rows.map(outgoing);
}

export async function revokeFunnelHandover(senderId: number, handoverId: number): Promise<void> {
  const revoked = await db.update(funnelHandovers).set({ status: "revoked", respondedAt: new Date() }).where(and(
    eq(funnelHandovers.id, handoverId), eq(funnelHandovers.senderId, senderId),
    or(eq(funnelHandovers.status, "pending"), staleAccepting(new Date())),
  )).returning({ id: funnelHandovers.id });
  if (!revoked.length) throw missing();
}

/**
 * Datensparsamkeit: Beantwortete, zurückgezogene und abgelaufene Übergaben samt
 * Empfängeradresse werden nach HANDOVER_RETENTION_DAYS gelöscht (stündlicher Job).
 */
export async function purgeFunnelHandovers(now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - HANDOVER_RETENTION_DAYS * DAY_MS);
  const deleted = await db.delete(funnelHandovers).where(or(
    and(inArray(funnelHandovers.status, ["accepted", "declined", "revoked"]), lt(funnelHandovers.respondedAt, cutoff)),
    lt(funnelHandovers.expiresAt, cutoff),
  )).returning({ id: funnelHandovers.id });
  return deleted.length;
}

export async function listIncomingHandovers(userId: number, verifiedEmail: string | null): Promise<IncomingFunnelHandover[]> {
  const user = await verifiedUser(userId, verifiedEmail);
  const rows = await db.select({
    id: funnelHandovers.id, funnelName: funnels.name, senderName: sql<string>`coalesce(${users.displayName}, ${users.username})`, senderEmail: users.email,
    createdAt: funnelHandovers.createdAt, expiresAt: funnelHandovers.expiresAt,
  }).from(funnelHandovers)
    .innerJoin(funnels, eq(funnels.id, funnelHandovers.sourceFunnelId))
    .innerJoin(users, eq(users.id, funnelHandovers.senderId))
    .where(and(
      eq(funnelHandovers.recipientEmail, user.email.toLowerCase()), eq(funnelHandovers.status, "pending"),
      gt(funnelHandovers.expiresAt, new Date()), isNull(funnels.deletedAt), isNull(users.deletedAt),
    )).orderBy(asc(funnelHandovers.createdAt)).limit(50);
  return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString(), expiresAt: row.expiresAt.toISOString() }));
}

export async function declineFunnelHandover(userId: number, verifiedEmail: string | null, handoverId: number): Promise<void> {
  const user = await verifiedUser(userId, verifiedEmail);
  const declined = await db.update(funnelHandovers).set({ status: "declined", respondedAt: new Date(), recipientId: user.id }).where(and(
    eq(funnelHandovers.id, handoverId), eq(funnelHandovers.recipientEmail, user.email.toLowerCase()),
    eq(funnelHandovers.status, "pending"),
  )).returning({ id: funnelHandovers.id });
  if (!declined.length) throw missing();
}

export interface AcceptOptions {
  /** Projektwurzel mit `uploads/` (Tests). */
  root?: string;
}

/**
 * Nimmt eine Übergabe an: Kopiert die Dateien des Absenders als eigene Dateien
 * des Empfängers, schreibt die Verweise um und legt den Funnel als Entwurf an.
 * Leads, Statistiken, Integrationen, Domain und Rechtslinks werden nicht übernommen.
 */
export async function acceptFunnelHandover(userId: number, verifiedEmail: string | null, handoverId: number, options: AcceptOptions = {}) {
  const user = await verifiedUser(userId, verifiedEmail);
  const email = user.email.toLowerCase();
  const now = new Date();

  // 1. Beanspruchen: verhindert doppelte Annahme bei parallelen Klicks.
  const [claimed] = await db.update(funnelHandovers).set({ status: "accepting", respondedAt: now }).where(and(
    eq(funnelHandovers.id, handoverId), eq(funnelHandovers.recipientEmail, email), gt(funnelHandovers.expiresAt, now),
    or(
      eq(funnelHandovers.status, "pending"),
      and(eq(funnelHandovers.status, "accepting"), lt(funnelHandovers.respondedAt, new Date(now.getTime() - STALE_ACCEPT_MS))),
    ),
  )).returning();
  if (!claimed) throw missing();

  // `now` dient als Kennung dieses Versuchs: Ein späterer Versuch (nach Hänger) überschreibt
  // respondedAt, dann darf dieser hier weder zurücksetzen noch abschließen.
  const mine = and(eq(funnelHandovers.id, handoverId), eq(funnelHandovers.status, "accepting"), eq(funnelHandovers.respondedAt, now));
  const release = () => db.update(funnelHandovers).set({ status: "pending", respondedAt: null }).where(mine);
  const root = options.root ?? process.cwd();
  const renamed = new Map<string, string>();
  /** Kopien eines gescheiterten Versuchs wieder entfernen (Datei, Zuordnung, Mediathek). */
  const discardCopies = async () => {
    const targets = Array.from(renamed.values());
    if (!targets.length) return;
    for (const target of targets) {
      await fs.unlink(accountFilePath(root, "public", target)).catch(() => undefined);
    }
    await db.delete(mediaAssets).where(and(eq(mediaAssets.userId, user.id), inArray(mediaAssets.filename, targets)));
    await db.delete(ownedUploads).where(and(eq(ownedUploads.userId, user.id), inArray(ownedUploads.filename, targets)));
  };

  try {
    const [sender] = await db.select({ id: users.id, erasureKey: users.erasureKey, deletedAt: users.deletedAt })
      .from(users).where(eq(users.id, claimed.senderId));
    if (!sender || await accountErasurePending(sender)) throw missing();
    const source = await storage.getFunnel(claimed.sourceFunnelId, claimed.senderId);
    if (!source || source.moderationBlockedAt) throw missing();
    if (!documentVersionSchema.safeParse(source.documentVersion ?? 1).success) {
      throw new HandoverError(409, "Dieser Funnel benötigt eine neuere Editorversion.", "EDITOR_UPDATE_REQUIRED");
    }

    // 2. Dateien des Absenders kopieren; fremde Dateien und Vorlagenbilder bleiben Verweise.
    const referenced = Array.from(collectUploadFilenames([source.pages, source.theme]));
    const owned = referenced.length ? await db.select({ filename: ownedUploads.filename }).from(ownedUploads).where(and(
      eq(ownedUploads.userId, claimed.senderId), eq(ownedUploads.area, "public"), inArray(ownedUploads.filename, referenced),
    )) : [];
    const media = owned.length ? await db.select().from(mediaAssets).where(and(
      eq(mediaAssets.userId, claimed.senderId), inArray(mediaAssets.filename, owned.map((file) => file.filename)),
    )) : [];
    const mediaByFile = new Map(media.map((row) => [row.filename, row]));
    for (const { filename } of owned) {
      const from = accountFilePath(root, "public", filename);
      const extension = path.extname(filename).toLowerCase();
      const target = `${randomUUID()}${/^\.[a-z0-9]{1,8}$/.test(extension) ? extension : ""}`;
      const to = accountFilePath(root, "public", target);
      try {
        await withOwnedUpload(user.id, "public", target, async (tx) => {
          await fs.copyFile(from, to, fsConstants.COPYFILE_EXCL);
          const asset = mediaByFile.get(filename);
          if (asset) {
            await registerMediaAsset(user.id, {
              filename: target, originalName: asset.originalName, bytes: asset.bytes, width: asset.width, height: asset.height,
            }, tx);
          }
        });
      } catch (error) {
        // Fehlt die Quelldatei, wäre der Verweis auch beim Absender leer: Verweis unverändert
        // lassen und die vorab reservierte, leere Zuordnung wieder entfernen.
        if ((error as NodeJS.ErrnoException).code === "ENOENT") {
          await db.delete(ownedUploads).where(and(eq(ownedUploads.filename, target), eq(ownedUploads.userId, user.id)));
          continue;
        }
        throw error;
      }
      renamed.set(filename, target);
    }

    // 3. Funnel anlegen und Übergabe abschließen, gemeinsam oder gar nicht.
    const pages = rewriteUploadRefs(source.pages, renamed);
    const theme = rewriteUploadRefs(themeForRecipient(source.theme as unknown as Record<string, unknown>), renamed);
    const funnel = await db.transaction(async (tx) => {
      const created = await storage.createFunnel({
        documentVersion: source.documentVersion as 1 | 2 | 3 | 4 | 5 | undefined,
        name: source.name,
        description: source.description ?? undefined,
        pages,
        theme: theme as unknown as typeof source.theme,
        status: "draft",
      }, user.id, tx);
      const [done] = await tx.update(funnelHandovers).set({
        status: "accepted", respondedAt: new Date(), recipientId: user.id, resultFunnelId: created.id,
      }).where(mine).returning({ id: funnelHandovers.id });
      if (!done) throw missing();
      return created;
    });
    return { funnelId: funnel.id, copiedFiles: renamed.size };
  } catch (error) {
    await discardCopies().catch(() => undefined);
    await release().catch(() => undefined);
    throw error;
  }
}
