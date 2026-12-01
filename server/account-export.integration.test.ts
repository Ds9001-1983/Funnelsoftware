// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { Writable } from "node:stream";
import { eq, inArray } from "drizzle-orm";
import sharp from "sharp";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import {
  brandStyles, contentTemplates, domains, funnelRecruitingConfigs, funnels, leads, mediaAssets, ownedUploads,
  recruitingMailRules, users,
} from "@shared/schema";

// Never infer a connection from DATABASE_URL or a project .env file.
const connection = process.env.ACCOUNT_EXPORT_TEST_DATABASE_URL;
if (connection) {
  const url = new URL(connection);
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || !/^\/funnelsoftware_e2e(?:_[a-z0-9_]+)?$/.test(url.pathname) || url.search || url.hash || !["postgres:", "postgresql:"].includes(url.protocol)) {
    throw new Error("Account export integration tests require a dedicated local *_e2e database");
  }
}

describe.skipIf(!connection)("Kontoexport und Import", () => {
  let exporter: typeof import("./account-export");
  let importer: typeof import("./account-import");
  let files: typeof import("./account-files");
  let database: typeof import("./db");
  let root: string;
  const createdUsers: number[] = [];
  const previousConnection = process.env.DATABASE_URL;

  beforeAll(async () => {
    process.env.DATABASE_URL = connection;
    exporter = await import("./account-export");
    importer = await import("./account-import");
    files = await import("./account-files");
    database = await import("./db");
    root = await fs.mkdtemp(path.join(os.tmpdir(), "account-export-test-"));
    await fs.mkdir(path.join(root, "uploads"));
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

  async function exportOf(userId: number) {
    const chunks: Buffer[] = [];
    const sink = new Writable({ write(chunk, _enc, done) { chunks.push(Buffer.from(chunk)); done(); } });
    const result = await exporter.streamAccountExport(userId, sink, { root });
    return { result, zip: new Uint8Array(Buffer.concat(chunks)) };
  }

  async function user(free = false) {
    const suffix = randomUUID().slice(0, 8);
    const [row] = await database.db.insert(users).values({
      username: `konto-${suffix}`, email: `konto-${suffix}@example.test`, password: "fixture", emailVerifiedAt: new Date(),
      isPro: !free, trialEndsAt: null,
    }).returning();
    createdUsers.push(row.id);
    return row;
  }

  async function fixture() {
    const owner = await user(true);
    const png = await sharp({ create: { width: 40, height: 20, channels: 3, background: "#ff0000" } }).png().toBuffer();
    const image = `${randomUUID()}.webp`;
    await files.withOwnedUpload(owner.id, "public", image, () => sharp(png).webp().toFile(files.accountFilePath(root, "public", image)));
    await database.db.insert(mediaAssets).values({ userId: owner.id, filename: image, originalName: "logo.png", name: "Logo", mimeType: "image/webp", bytes: 100, width: 40, height: 20 });
    const audio = `${randomUUID()}.mp3`;
    await files.withOwnedUpload(owner.id, "public", audio, () => fs.writeFile(files.accountFilePath(root, "public", audio), "ID3-synthetic"));
    const [funnel] = await database.db.insert(funnels).values({
      userId: owner.id, name: "Bewerbung Müller & Söhne", slug: `bewerbung-${owner.id}`, status: "published",
      pages: [{ id: "p1", type: "welcome", title: "Start", elements: [
        { id: "e1", type: "image", imageUrl: `/uploads/${image}` },
        { id: "e2", type: "audio", audioUrl: `/uploads/${audio}` },
      ] }] as never,
      theme: { primaryColor: "#123456", backgroundColor: "#ffffff", textColor: "#111111", fontFamily: "Inter", source: { id: 1, version: 1 } } as never,
      webhookUrl: "https://hooks.example.test/x", webhookSecret: "secret-webhook-123", metaPixelId: "999", metaCapiToken: "capi-geheim-456",
      impressumUrl: "https://kunde.example.test/impressum",
    }).returning();
    await database.db.insert(domains).values({ funnelId: funnel.id, userId: owner.id, hostname: `bewerbung-${owner.id}.example.test`, verified: true, verificationToken: "token-geheim-789" });
    await database.db.insert(funnelRecruitingConfigs).values({ funnelId: funnel.id, stages: [{ id: "neu", label: "Neu" }] as never });
    await database.db.insert(recruitingMailRules).values({ funnelId: funnel.id, ruleKey: "eingang", trigger: "created", subject: "Danke", body: "Wir melden uns.", senderName: "Kunde" });
    await database.db.insert(brandStyles).values({ userId: owner.id, name: "Hausstil", theme: { primaryColor: "#000000" } as never });
    await database.db.insert(contentTemplates).values({ userId: owner.id, name: "Kontaktseite", kind: "page", content: { page: { id: "x" } } as never });
    await database.db.insert(leads).values([
      { userId: owner.id, funnelId: funnel.id, name: "=HYPERLINK(\"http://evil\")", email: "lead@example.test", answers: { frage: "Antwort; mit Semikolon" }, consentVersion: "v3", answerSnapshot: { frage: { label: "Deine Frage" } } as never },
    ]);
    return { owner, funnel, image, audio };
  }

  it("exportiert Funnels, Leads, Medien und Bibliothek ohne Geheimnisse", async () => {
    const f = await fixture();
    const { result, zip } = await exportOf(f.owner.id);
    expect(result.missing).toEqual([]);
    const entries = unzipSync(zip);
    const names = Object.keys(entries);
    const manifest = JSON.parse(strFromU8(entries["manifest.json"]));
    expect(manifest).toMatchObject({ format: "trichterwerk-export", version: 1, counts: { funnels: 1, leads: 1, media: 2, brandStyles: 1, pageTemplates: 1 } });
    expect(names).toEqual(expect.arrayContaining(["LIESMICH.txt", "leads/leads.json", "media/media.json", "bibliothek/markenstile.json", "bibliothek/seitenvorlagen.json", `media/${f.image}`, `media/${f.audio}`]));

    const funnelFile = names.find((n) => n.startsWith("funnels/"))!;
    expect(funnelFile).toMatch(/^funnels\/\d+-bewerbung-\d+\.json$/);
    const funnel = JSON.parse(strFromU8(entries[funnelFile]));
    expect(funnel).toMatchObject({
      name: "Bewerbung Müller & Söhne", status: "published",
      settings: { webhookUrl: "https://hooks.example.test/x", metaPixelId: "999", impressumUrl: "https://kunde.example.test/impressum" },
      domains: [{ hostname: `bewerbung-${f.owner.id}.example.test`, verified: true }],
      recruiting: { stages: [{ id: "neu", label: "Neu" }], mailRules: [expect.objectContaining({ ruleKey: "eingang", subject: "Danke" })] },
    });
    // Kein Geheimnis an irgendeiner Stelle im Archiv.
    const everything = names.filter((n) => !n.startsWith("media/") || n.endsWith(".json")).map((n) => strFromU8(entries[n])).join("\n");
    for (const secret of ["secret-webhook-123", "capi-geheim-456", "token-geheim-789", "fixture"]) expect(everything).not.toContain(secret);

    expect(Buffer.from(entries[`media/${f.audio}`]).toString()).toBe("ID3-synthetic");
    const exportedLeads = JSON.parse(strFromU8(entries["leads/leads.json"]));
    expect(exportedLeads).toEqual([expect.objectContaining({ consentVersion: "v3", answerSnapshot: { frage: { label: "Deine Frage" } }, restricted: false })]);
    const csvName = names.find((n) => n.startsWith("leads/") && n.endsWith(".csv"))!;
    const csv = strFromU8(entries[csvName]);
    // UTF-8-BOM für Excel (TextDecoder entfernt es beim Lesen, deshalb Rohbytes prüfen).
    expect(Array.from(entries[csvName].slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    expect(csv).toContain("id;erstellt_am;funnel;name;email");
    expect(csv).toContain("\"'=HYPERLINK(\"\"http://evil\"\")\"");
    expect(csv).toContain('"{""frage"":""Antwort; mit Semikolon""}"');
  });

  it("blendet im Free-Plan Kontaktdaten über dem Monatslimit aus, wie in der Anwendung", async () => {
    const owner = await user(true);
    await database.db.update(users).set({ isPro: false, trialEndsAt: null }).where(eq(users.id, owner.id));
    const [funnel] = await database.db.insert(funnels).values({ userId: owner.id, name: "Viele Leads" }).returning();
    const now = new Date();
    await database.db.insert(leads).values(Array.from({ length: 101 }, (_, i) => ({ userId: owner.id, funnelId: funnel.id, email: `l${i}@example.test`, createdAt: now })));
    const { zip } = await exportOf(owner.id);
    const exported = JSON.parse(strFromU8(unzipSync(zip)["leads/leads.json"])) as { email: string | null; restricted: boolean }[];
    expect(exported).toHaveLength(101);
    expect(exported.filter((l) => l.restricted)).toHaveLength(1);
    expect(exported.find((l) => l.restricted)?.email).toBeNull();
  });

  it("bricht den Export bei geschlossener Verbindung ab, statt zu hängen", async () => {
    const f = await fixture();
    let writes = 0;
    const sink = new Writable({
      highWaterMark: 1,
      write(_chunk, _enc, done) {
        writes++;
        if (writes === 1) setImmediate(() => sink.destroy());
        setImmediate(done);
      },
    });
    sink.on("error", () => undefined);
    await expect(exporter.streamAccountExport(f.owner.id, sink, { root })).rejects.toThrow(/abgebrochen/);
  });

  it("importiert Funnels mit eigenen Medienkopien als Entwürfe, ohne Leads und Integrationen", async () => {
    const f = await fixture();
    const { zip } = await exportOf(f.owner.id);
    const target = await user(true);
    const result = await importer.importAccountExport(target.id, Buffer.from(zip), { root });
    expect(result).toEqual({ funnels: 1, media: 2, skipped: [] });

    const [copy] = await database.db.select().from(funnels).where(eq(funnels.userId, target.id));
    expect(copy).toMatchObject({ name: "Bewerbung Müller & Söhne", status: "draft", webhookUrl: null, webhookSecret: null, metaPixelId: null, metaCapiToken: null, impressumUrl: null, slug: null });
    expect((copy.theme as Record<string, unknown>).source).toBeUndefined();
    const elements = (copy.pages as Array<{ elements: Array<{ imageUrl?: string; audioUrl?: string }> }>)[0].elements;
    const newImage = elements[0].imageUrl!.replace("/uploads/", "");
    const newAudio = elements[1].audioUrl!.replace("/uploads/", "");
    expect(newImage).toMatch(/^[0-9a-f-]{36}\.webp$/);
    expect(newImage).not.toBe(f.image);
    expect(newAudio).toMatch(/^[0-9a-f-]{36}\.mp3$/);
    const owners = await database.db.select().from(ownedUploads).where(inArray(ownedUploads.filename, [newImage, newAudio]));
    expect(owners.map((o) => o.userId)).toEqual([target.id, target.id]);
    const [media] = await database.db.select().from(mediaAssets).where(eq(mediaAssets.filename, newImage));
    expect(media).toMatchObject({ userId: target.id, width: 40, height: 20 });
    expect(await database.db.select().from(leads).where(eq(leads.userId, target.id))).toEqual([]);
  });

  it("stoppt Zip-Bomben an der tatsächlichen Größe, auch bei gefälschter Größenangabe", async () => {
    const target = await user(true);
    const manifest = strToU8(JSON.stringify({ format: "trichterwerk-export", version: 1, exportedAt: new Date().toISOString() }));
    const funnel = strToU8(JSON.stringify({
      name: "Bombe", documentVersion: 1,
      pages: [{ id: "p1", type: "welcome", title: "Start", elements: [{ id: "e1", type: "image", imageUrl: "/uploads/bombe.png" }] }],
      theme: { primaryColor: "#000000", backgroundColor: "#ffffff", textColor: "#111111", fontFamily: "Inter" },
    }));
    // 20 MB Nullen, komprimiert wenige KB; erlaubt sind 10 MB je Bild.
    const bomb = zipSync({ "manifest.json": manifest, "funnels/1.json": funnel, "media/bombe.png": [new Uint8Array(20 * 1024 * 1024), { level: 9 }] });
    expect(bomb.length).toBeLessThan(1024 * 1024);
    await expect(importer.importAccountExport(target.id, Buffer.from(bomb), { root })).rejects.toMatchObject({ status: 400 });
    // Gefälschte Größenangabe (1 Byte) im lokalen und im zentralen Header ändert nichts.
    const forged = Buffer.from(bomb);
    for (let i = 0; i < forged.length - 4; i++) {
      const sig = forged.readUInt32LE(i);
      if (sig === 0x04034b50 && forged.subarray(i + 30, i + 30 + 15).toString() === "media/bombe.png") forged.writeUInt32LE(1, i + 22);
      if (sig === 0x02014b50 && forged.subarray(i + 46, i + 46 + 15).toString() === "media/bombe.png") forged.writeUInt32LE(1, i + 24);
    }
    await expect(importer.importAccountExport(target.id, forged, { root })).rejects.toMatchObject({ status: 400 });
    expect(await database.db.select().from(funnels).where(eq(funnels.userId, target.id))).toEqual([]);
    expect(await database.db.select().from(ownedUploads).where(eq(ownedUploads.userId, target.id))).toEqual([]);
  });

  it("weist fremde Archive ab und ignoriert unerwartete Pfade und kaputte Bilder", async () => {
    const target = await user(true);
    await expect(importer.importAccountExport(target.id, Buffer.from("kein zip"), { root })).rejects.toMatchObject({ status: 400 });
    await expect(importer.importAccountExport(target.id, Buffer.from(zipSync({ "funnels/1.json": strToU8("{}") })), { root })).rejects.toMatchObject({ status: 400 });
    const manifest = strToU8(JSON.stringify({ format: "trichterwerk-export", version: 1, exportedAt: new Date().toISOString() }));
    const funnel = (refs: string[]) => strToU8(JSON.stringify({
      name: "Manipuliert", documentVersion: 1,
      pages: [{ id: "p1", type: "welcome", title: "Start", elements: refs.map((r, i) => ({ id: `e${i}`, type: "image", imageUrl: `/uploads/${r}` })) }],
      theme: { primaryColor: "#000000", backgroundColor: "#ffffff", textColor: "#111111", fontFamily: "Inter" },
    }));
    const archive = zipSync({
      "manifest.json": manifest,
      "funnels/1.json": funnel(["kaputt.png", "fehlt.webp"]),
      "funnels/2.json": strToU8(JSON.stringify({ name: "" })),
      "funnels/3.json": strToU8("null"),
      "media/kaputt.png": strToU8("keine bilddaten"),
      "../ausbruch.txt": strToU8("x"),
      "media/skript.js": strToU8("alert(1)"),
    });
    const result = await importer.importAccountExport(target.id, Buffer.from(archive), { root });
    expect(result.funnels).toBe(1);
    expect(result.media).toBe(0);
    expect(result.skipped).toEqual(expect.arrayContaining(["funnels/2.json: ungültiger Funnel", "funnels/3.json: ungültiger Funnel", "media/kaputt.png: Datei konnte nicht gelesen werden"]));
    expect(await database.db.select().from(ownedUploads).where(eq(ownedUploads.userId, target.id))).toEqual([]);
    await expect(fs.stat(path.join(root, "ausbruch.txt"))).rejects.toMatchObject({ code: "ENOENT" });
    const [copy] = await database.db.select().from(funnels).where(eq(funnels.userId, target.id));
    expect(JSON.stringify(copy.pages)).toContain("/uploads/kaputt.png");
  });
});
