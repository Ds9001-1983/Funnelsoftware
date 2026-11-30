// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { and, eq, inArray, sql } from "drizzle-orm";
import { funnelHandovers, funnels, mediaAssets, ownedUploads, users } from "@shared/schema";

// Never infer a connection from DATABASE_URL or a project .env file.
const connection = process.env.FUNNEL_HANDOVER_TEST_DATABASE_URL;
if (connection) {
  const url = new URL(connection);
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || !/^\/funnelsoftware_e2e(?:_[a-z0-9_]+)?$/.test(url.pathname) || url.search || url.hash || !["postgres:", "postgresql:"].includes(url.protocol)) {
    throw new Error("Funnel handover integration tests require a dedicated local *_e2e database");
  }
}

describe.skipIf(!connection)("Funnel-Übergabe zwischen Konten", () => {
  let api: typeof import("./funnel-handovers");
  let files: typeof import("./account-files");
  let database: typeof import("./db");
  let root: string;
  const createdUsers: number[] = [];
  const previousConnection = process.env.DATABASE_URL;

  beforeAll(async () => {
    process.env.DATABASE_URL = connection;
    api = await import("./funnel-handovers");
    files = await import("./account-files");
    database = await import("./db");
    root = await fs.mkdtemp(path.join(os.tmpdir(), "funnel-handover-test-"));
    await fs.mkdir(path.join(root, "uploads"));
    await database.db.execute(sql`CREATE TABLE IF NOT EXISTS "session" (sid varchar PRIMARY KEY, sess json NOT NULL, expire timestamp NOT NULL)`);
  });

  afterAll(async () => {
    if (database) {
      if (createdUsers.length) await database.db.delete(users).where(inArray(users.id, createdUsers));
      await database.pool.end();
    }
    if (root) await fs.rm(root, { recursive: true, force: true });
    if (previousConnection === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousConnection;
  });

  const exists = (file: string) => fs.stat(file).then(() => true, () => false);

  async function upload(userId: number, ext: "webp" | "mp3", content: string, withMedia: boolean) {
    const filename = `${randomUUID()}.${ext}`;
    await files.withOwnedUpload(userId, "public", filename, () => fs.writeFile(files.accountFilePath(root, "public", filename), content));
    if (withMedia) {
      await database.db.insert(mediaAssets).values({
        userId, filename, originalName: "logo.png", name: "logo.png", mimeType: "image/webp", bytes: content.length, width: 40, height: 20,
      });
    }
    return filename;
  }

  async function fixture() {
    const suffix = randomUUID();
    const rows = await database.db.insert(users).values([
      { username: `agentur-${suffix}`, displayName: "Agentur Beispiel", email: `agentur-${suffix}@example.test`, password: "fixture", isPro: true, emailVerifiedAt: new Date() },
      { username: `kunde-${suffix}`, email: `kunde-${suffix}@example.test`, password: "fixture", isPro: false, trialEndsAt: null, emailVerifiedAt: new Date() },
      { username: `fremd-${suffix}`, email: `fremd-${suffix}@example.test`, password: "fixture", isPro: true, emailVerifiedAt: new Date() },
      { username: `offen-${suffix}`, email: `offen-${suffix}@example.test`, password: "fixture", emailVerifiedAt: null },
    ]).returning();
    createdUsers.push(...rows.map((row) => row.id));
    const [sender, recipient, other, unverified] = rows;
    const image = await upload(sender.id, "webp", "bild-der-agentur", true);
    const audio = await upload(sender.id, "mp3", "ton-der-agentur", false);
    const foreign = await upload(other.id, "webp", "fremdes-bild", true);
    const [source] = await database.db.insert(funnels).values({
      userId: sender.id,
      name: "Bewerber-Funnel Kunde",
      description: "Für den Kunden gebaut",
      pages: [{
        id: "p1", type: "welcome", title: "Start", backgroundImage: `/uploads/${image}`,
        elements: [
          { id: "e1", type: "image", imageUrl: `/uploads/${image}` },
          { id: "e2", type: "audio", audioUrl: `/uploads/${audio}` },
          { id: "e3", type: "image", imageUrl: `/uploads/${foreign}` },
          { id: "e4", type: "image", imageUrl: "/templates/recruiting/hero.webp" },
        ],
      }] as never,
      theme: { primaryColor: "#123456", backgroundColor: "#ffffff", textColor: "#111111", fontFamily: "Inter", source: { id: 999, version: 1 } } as never,
      webhookUrl: "https://hooks.example.test/geheim", webhookSecret: "geheim", metaPixelId: "123", metaCapiToken: "capi-geheim",
      impressumUrl: "https://agentur.example.test/impressum",
    }).returning();
    return { sender, recipient, other, unverified, image, audio, foreign, source };
  }

  it("übergibt eine unabhängige Kopie mit eigenen Dateien und ohne Integrationen", async () => {
    const f = await fixture();
    const created = await api.createFunnelHandover(f.sender.id, f.sender.email, f.source.id, f.recipient.email.toUpperCase());
    expect(created).toMatchObject({ funnelName: "Bewerber-Funnel Kunde", senderName: "Agentur Beispiel", handover: { status: "pending", recipientEmail: f.recipient.email } });

    expect(await api.listIncomingHandovers(f.other.id, f.other.email)).toEqual([]);
    const incoming = await api.listIncomingHandovers(f.recipient.id, f.recipient.email);
    expect(incoming).toEqual([expect.objectContaining({ id: created.handover.id, funnelName: "Bewerber-Funnel Kunde", senderName: "Agentur Beispiel", senderEmail: f.sender.email })]);

    const result = await api.acceptFunnelHandover(f.recipient.id, f.recipient.email, created.handover.id, { root });
    expect(result.copiedFiles).toBe(2);

    const [copy] = await database.db.select().from(funnels).where(eq(funnels.id, result.funnelId));
    expect(copy).toMatchObject({ userId: f.recipient.id, name: "Bewerber-Funnel Kunde", status: "draft", webhookUrl: null, webhookSecret: null, metaPixelId: null, metaCapiToken: null, impressumUrl: null });
    expect((copy.theme as Record<string, unknown>).source).toBeUndefined();
    const page = (copy.pages as Array<{ backgroundImage: string; elements: Array<{ imageUrl?: string; audioUrl?: string }> }>)[0];
    const newImage = page.elements[0].imageUrl!.replace("/uploads/", "");
    const newAudio = page.elements[1].audioUrl!.replace("/uploads/", "");
    expect(newImage).not.toBe(f.image);
    expect(newAudio).not.toBe(f.audio);
    expect(page.backgroundImage).toBe(`/uploads/${newImage}`);
    expect(page.elements[2].imageUrl).toBe(`/uploads/${f.foreign}`);
    expect(page.elements[3].imageUrl).toBe("/templates/recruiting/hero.webp");

    expect(await fs.readFile(files.accountFilePath(root, "public", newImage), "utf8")).toBe("bild-der-agentur");
    expect(await fs.readFile(files.accountFilePath(root, "public", newAudio), "utf8")).toBe("ton-der-agentur");
    const owners = await database.db.select().from(ownedUploads).where(inArray(ownedUploads.filename, [newImage, newAudio]));
    expect(owners.map((row) => row.userId)).toEqual([f.recipient.id, f.recipient.id]);
    const [media] = await database.db.select().from(mediaAssets).where(eq(mediaAssets.filename, newImage));
    expect(media).toMatchObject({ userId: f.recipient.id, originalName: "logo.png", width: 40, height: 20 });

    const [source] = await database.db.select().from(funnels).where(eq(funnels.id, f.source.id));
    expect(source.userId).toBe(f.sender.id);
    expect((await api.listOutgoingHandovers(f.sender.id, f.source.id))[0]).toMatchObject({ status: "accepted" });
    expect(await api.listIncomingHandovers(f.recipient.id, f.recipient.email)).toEqual([]);
    await expect(api.acceptFunnelHandover(f.recipient.id, f.recipient.email, created.handover.id, { root })).rejects.toMatchObject({ status: 404 });

    // Löscht die Agentur später ihr Konto, bleiben die Bilder des Kunden erhalten.
    await files.deleteAccountWithFiles(f.sender.id, { root });
    expect(await exists(files.accountFilePath(root, "public", f.image))).toBe(false);
    expect(await exists(files.accountFilePath(root, "public", newImage))).toBe(true);
    expect(await exists(files.accountFilePath(root, "public", newAudio))).toBe(true);
  });

  it("lässt nur die bestätigte Empfängeradresse annehmen", async () => {
    const f = await fixture();
    const { handover } = await api.createFunnelHandover(f.sender.id, f.sender.email, f.source.id, f.recipient.email);
    await expect(api.acceptFunnelHandover(f.other.id, f.other.email, handover.id, { root })).rejects.toMatchObject({ status: 404 });
    await expect(api.acceptFunnelHandover(f.recipient.id, f.other.email, handover.id, { root })).rejects.toMatchObject({ status: 403 });
    await expect(api.acceptFunnelHandover(f.unverified.id, f.unverified.email, handover.id, { root })).rejects.toMatchObject({ status: 403 });
    await expect(api.declineFunnelHandover(f.other.id, f.other.email, handover.id)).rejects.toMatchObject({ status: 404 });
    await expect(api.revokeFunnelHandover(f.other.id, handover.id)).rejects.toMatchObject({ status: 404 });
    await expect(api.listOutgoingHandovers(f.other.id, f.source.id)).rejects.toMatchObject({ status: 404 });
    expect((await database.db.select().from(funnels).where(eq(funnels.userId, f.recipient.id)))).toEqual([]);
  });

  it("verhindert Selbst-Übergaben, doppelte offene Übergaben und fremde Funnels", async () => {
    const f = await fixture();
    await expect(api.createFunnelHandover(f.sender.id, f.sender.email, f.source.id, f.sender.email)).rejects.toMatchObject({ status: 400 });
    await expect(api.createFunnelHandover(f.other.id, f.other.email, f.source.id, f.recipient.email)).rejects.toMatchObject({ status: 404 });
    await expect(api.createFunnelHandover(f.unverified.id, f.unverified.email, f.source.id, f.recipient.email)).rejects.toMatchObject({ status: 403 });
    await api.createFunnelHandover(f.sender.id, f.sender.email, f.source.id, f.recipient.email);
    await expect(api.createFunnelHandover(f.sender.id, f.sender.email, f.source.id, f.recipient.email)).rejects.toMatchObject({ status: 409 });
  });

  it("respektiert Zurückziehen, Ablehnen und Ablauf", async () => {
    const f = await fixture();
    const first = await api.createFunnelHandover(f.sender.id, f.sender.email, f.source.id, f.recipient.email);
    await api.revokeFunnelHandover(f.sender.id, first.handover.id);
    await expect(api.acceptFunnelHandover(f.recipient.id, f.recipient.email, first.handover.id, { root })).rejects.toMatchObject({ status: 404 });

    const second = await api.createFunnelHandover(f.sender.id, f.sender.email, f.source.id, f.recipient.email);
    await api.declineFunnelHandover(f.recipient.id, f.recipient.email, second.handover.id);
    expect((await api.listOutgoingHandovers(f.sender.id, f.source.id)).map((h) => h.status)).toEqual(["declined", "revoked"]);

    const third = await api.createFunnelHandover(f.sender.id, f.sender.email, f.source.id, f.recipient.email);
    await database.db.update(funnelHandovers).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(funnelHandovers.id, third.handover.id));
    expect(await api.listIncomingHandovers(f.recipient.id, f.recipient.email)).toEqual([]);
    await expect(api.acceptFunnelHandover(f.recipient.id, f.recipient.email, third.handover.id, { root })).rejects.toMatchObject({ status: 404 });
    expect((await api.listOutgoingHandovers(f.sender.id, f.source.id))[0].status).toBe("expired");
    // Eine abgelaufene Übergabe blockiert keine neue an dieselbe Adresse.
    await expect(api.createFunnelHandover(f.sender.id, f.sender.email, f.source.id, f.recipient.email)).resolves.toMatchObject({ handover: { status: "pending" } });
  });

  it("legt bei gleichzeitigen Klicks genau einen Funnel an", async () => {
    const f = await fixture();
    const { handover } = await api.createFunnelHandover(f.sender.id, f.sender.email, f.source.id, f.recipient.email);
    const results = await Promise.allSettled([
      api.acceptFunnelHandover(f.recipient.id, f.recipient.email, handover.id, { root }),
      api.acceptFunnelHandover(f.recipient.id, f.recipient.email, handover.id, { root }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await database.db.select().from(funnels).where(eq(funnels.userId, f.recipient.id))).toHaveLength(1);
  });

  it("begrenzt Übergaben je Empfängeradresse und Tag, auch über Zurückziehen hinweg", async () => {
    const f = await fixture();
    for (let i = 0; i < 5; i++) {
      const { handover } = await api.createFunnelHandover(f.sender.id, f.sender.email, f.source.id, f.recipient.email);
      await api.revokeFunnelHandover(f.sender.id, handover.id);
    }
    await expect(api.createFunnelHandover(f.sender.id, f.sender.email, f.source.id, f.recipient.email)).rejects.toMatchObject({ status: 429 });
  });

  it("gibt eine hängengebliebene Annahme frei: zurückziehbar und neu sendbar", async () => {
    const f = await fixture();
    const { handover } = await api.createFunnelHandover(f.sender.id, f.sender.email, f.source.id, f.recipient.email);
    const stale = new Date(Date.now() - 11 * 60 * 1000);
    await database.db.update(funnelHandovers).set({ status: "accepting", respondedAt: stale }).where(eq(funnelHandovers.id, handover.id));
    // Neu senden räumt die hängende Annahme ab.
    const again = await api.createFunnelHandover(f.sender.id, f.sender.email, f.source.id, f.recipient.email);
    expect(again.handover.status).toBe("pending");
    const [old] = await database.db.select().from(funnelHandovers).where(eq(funnelHandovers.id, handover.id));
    expect(old.status).toBe("revoked");
    // Eine hängende Annahme kann der Absender auch direkt zurückziehen.
    await database.db.update(funnelHandovers).set({ status: "accepting", respondedAt: stale }).where(eq(funnelHandovers.id, again.handover.id));
    await api.revokeFunnelHandover(f.sender.id, again.handover.id);
    // Eine frische (laufende) Annahme dagegen nicht.
    const third = await api.createFunnelHandover(f.sender.id, f.sender.email, f.source.id, f.recipient.email);
    await database.db.update(funnelHandovers).set({ status: "accepting", respondedAt: new Date() }).where(eq(funnelHandovers.id, third.handover.id));
    await expect(api.revokeFunnelHandover(f.sender.id, third.handover.id)).rejects.toMatchObject({ status: 404 });
  });

  it("löscht beantwortete und abgelaufene Übergaben samt Adresse nach 90 Tagen", async () => {
    const f = await fixture();
    const old = new Date(Date.now() - 91 * 24 * 60 * 60 * 1000);
    const rows = await database.db.insert(funnelHandovers).values([
      { senderId: f.sender.id, sourceFunnelId: f.source.id, recipientEmail: `alt-abgelehnt-${f.recipient.email}`, status: "declined", respondedAt: old, createdAt: old, expiresAt: new Date(old.getTime() + 30 * 24 * 60 * 60 * 1000) },
      { senderId: f.sender.id, sourceFunnelId: f.source.id, recipientEmail: `alt-abgelaufen-${f.recipient.email}`, status: "pending", createdAt: old, expiresAt: old },
      { senderId: f.sender.id, sourceFunnelId: f.source.id, recipientEmail: `frisch-${f.recipient.email}`, status: "declined", respondedAt: new Date(), expiresAt: new Date(Date.now() + 1000) },
    ]).returning();
    await api.purgeFunnelHandovers();
    const left = await database.db.select({ id: funnelHandovers.id }).from(funnelHandovers).where(inArray(funnelHandovers.id, rows.map((row) => row.id)));
    expect(left.map((row) => row.id)).toEqual([rows[2].id]);
  });

  it("schlägt fehl, wenn der Absender den Funnel inzwischen gelöscht hat, und bleibt offen für nichts", async () => {
    const f = await fixture();
    const { handover } = await api.createFunnelHandover(f.sender.id, f.sender.email, f.source.id, f.recipient.email);
    await database.db.update(funnels).set({ deletedAt: new Date() }).where(eq(funnels.id, f.source.id));
    expect(await api.listIncomingHandovers(f.recipient.id, f.recipient.email)).toEqual([]);
    await expect(api.acceptFunnelHandover(f.recipient.id, f.recipient.email, handover.id, { root })).rejects.toMatchObject({ status: 404 });
    const [row] = await database.db.select().from(funnelHandovers).where(and(eq(funnelHandovers.id, handover.id)));
    expect(row.status).toBe("pending");
    expect(await database.db.select().from(funnels).where(eq(funnels.userId, f.recipient.id))).toEqual([]);
  });
});
