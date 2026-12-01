// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { contentReports, domains, funnels, users } from "@shared/schema";

// Never infer a connection from DATABASE_URL or a project .env file.
const connection = process.env.CONTENT_REPORT_TEST_DATABASE_URL;
if (connection) {
  const url = new URL(connection);
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || !/^\/funnelsoftware_e2e(?:_[a-z0-9_]+)?$/.test(url.pathname) || url.search || url.hash || !["postgres:", "postgresql:"].includes(url.protocol)) {
    throw new Error("Content report integration tests require a dedicated local *_e2e database");
  }
}

describe.skipIf(!connection)("Meldungen rechtswidriger Inhalte", () => {
  let api: typeof import("./content-reports");
  let database: typeof import("./db");
  const createdUsers: number[] = [];
  const createdReports: number[] = [];
  const previousConnection = process.env.DATABASE_URL;

  beforeAll(async () => {
    process.env.DATABASE_URL = connection;
    api = await import("./content-reports");
    database = await import("./db");
  });

  afterAll(async () => {
    if (database) {
      if (createdReports.length) await database.db.delete(contentReports).where(inArray(contentReports.id, createdReports));
      if (createdUsers.length) await database.db.delete(users).where(inArray(users.id, createdUsers));
      await database.pool.end();
    }
    if (previousConnection === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousConnection;
  });

  async function fixture() {
    const suffix = randomUUID().slice(0, 8);
    const [owner] = await database.db.insert(users).values({
      username: `kunde-${suffix}`, email: `kunde-${suffix}@example.test`, password: "fixture", emailVerifiedAt: new Date(),
    }).returning();
    createdUsers.push(owner.id);
    const [published, other] = await database.db.insert(funnels).values([
      { userId: owner.id, name: "Gemeldeter Funnel", slug: `gemeldet-${suffix}`, status: "published" },
      { userId: owner.id, name: "Kundendomain-Funnel", status: "published" },
    ]).returning();
    await database.db.insert(domains).values([
      { funnelId: other.id, userId: owner.id, hostname: `funnel-${suffix}.example.test`, verified: true, verificationToken: "t1" },
      { funnelId: published.id, userId: owner.id, hostname: `offen-${suffix}.example.test`, verified: false, verificationToken: "t2" },
    ]);
    return { owner, published, other, suffix };
  }

  async function report(url: string, extra: Partial<import("./content-reports").NewContentReport> = {}) {
    const row = await api.createContentReport({
      url, category: "betrug", explanation: "Phishing-Formular, das Bankdaten unter falschem Namen abfragt.",
      name: "Erika Muster", email: "erika@example.test", ...extra,
    });
    createdReports.push(row.id);
    return row;
  }

  it("ordnet Meldungen über Slug, UUID und bestätigte Kundendomain dem Funnel zu", async () => {
    const f = await fixture();
    expect((await report(`https://trichterwerk.de/f/${f.published.slug}`)).funnelId).toBe(f.published.id);
    expect((await report(`https://trichterwerk.de/f/${f.published.uuid}?a=1`)).funnelId).toBe(f.published.id);
    expect((await report(`https://funnel-${f.suffix}.example.test/start`)).funnelId).toBe(f.other.id);
    // Unbestätigte Domain und fremde Adressen bleiben unzugeordnet, werden aber angenommen.
    expect((await report(`https://offen-${f.suffix}.example.test/`)).funnelId).toBeNull();
    const loose = await report("https://irgendwo.example.test/seite");
    expect(loose.funnelId).toBeNull();
    expect(loose.reference).toMatch(/^TW-[A-HJ-NP-Z2-9]{8}$/);
    expect(loose.status).toBe("received");
  });

  it("listet offene Meldungen mit Funnel und Kunde", async () => {
    const f = await fixture();
    const row = await report(`https://trichterwerk.de/f/${f.published.slug}`);
    const { reports } = await api.listContentReports("open", 100);
    expect(reports.find((r) => r.id === row.id)).toMatchObject({
      reference: row.reference, status: "received",
      funnel: { id: f.published.id, name: "Gemeldeter Funnel", status: "published", ownerEmail: f.owner.email },
    });
  });

  it("sperrt bei Verstoß und nimmt den Funnel offline, ohne Inhalte zu löschen", async () => {
    const f = await fixture();
    const row = await report(`https://trichterwerk.de/f/${f.published.slug}`);
    const review = await api.decideContentReport(row.id, { status: "in_review" });
    expect(review.report).toMatchObject({ status: "in_review", decidedAt: null });
    const result = await api.decideContentReport(row.id, { status: "removed", decisionNote: "Eindeutige Phishing-Seite einer Bank." });
    expect(result).toMatchObject({ unpublished: true, changed: true, funnel: { id: f.published.id, ownerEmail: f.owner.email } });
    expect(result.report.decidedAt).not.toBeNull();
    const [after] = await database.db.select().from(funnels).where(eq(funnels.id, f.published.id));
    expect(after).toMatchObject({ status: "draft", name: "Gemeldeter Funnel", deletedAt: null });
    expect(after.moderationBlockedAt).not.toBeNull();
    // Dieselbe Entscheidung erneut: abgelehnt, keine zweite Mail.
    await expect(api.decideContentReport(row.id, { status: "removed", decisionNote: "Eindeutige Phishing-Seite einer Bank." })).rejects.toMatchObject({ status: 409 });
    // Die Begründung an den Kunden steht aus, bis sie zugestellt ist.
    expect((await api.pendingOwnerNotices()).some((n) => n.id === row.id)).toBe(true);
    await api.markOwnerNotified(row.id);
    expect((await api.pendingOwnerNotices()).some((n) => n.id === row.id)).toBe(false);
    // Nach Widerspruch: „Kein Verstoß“ hebt die Sperre auf, der Funnel bleibt Entwurf.
    await api.decideContentReport(row.id, { status: "rejected", decisionNote: "Nach Widerspruch geprüft: zulässiges Angebot." });
    const [cleared] = await database.db.select().from(funnels).where(eq(funnels.id, f.published.id));
    expect(cleared).toMatchObject({ status: "draft", moderationBlockedAt: null });
    expect((await api.listContentReports("decided", 100)).reports.some((r) => r.id === row.id)).toBe(true);
    expect((await api.listContentReports("open", 100)).reports.some((r) => r.id === row.id)).toBe(false);
  });

  it("lässt bei Ablehnung den Funnel online und verweigert Offline-Nehmen ohne Zuordnung", async () => {
    const f = await fixture();
    const row = await report(`https://trichterwerk.de/f/${f.published.slug}`);
    await api.decideContentReport(row.id, { status: "rejected", decisionNote: "Zulässige Werbung, kein Verstoß erkennbar." });
    const [after] = await database.db.select().from(funnels).where(eq(funnels.id, f.published.id));
    expect(after.status).toBe("published");
    const loose = await report("https://irgendwo.example.test/seite");
    await expect(api.decideContentReport(loose.id, { status: "removed", decisionNote: "Verstoß, aber nicht bei uns gehostet." }))
      .rejects.toMatchObject({ status: 409 });
    const [still] = await database.db.select().from(funnels).where(eq(funnels.id, f.published.id));
    expect(still.moderationBlockedAt).toBeNull();
    await expect(api.decideContentReport(999_999_999, { status: "in_review" })).rejects.toMatchObject({ status: 404 });
  });

  it("löscht entschiedene Meldungen nach 12 Monaten, offene nie", async () => {
    const f = await fixture();
    const old = new Date(Date.now() - 366 * 24 * 60 * 60 * 1000);
    const decided = await report(`https://trichterwerk.de/f/${f.published.slug}`);
    const open = await report(`https://trichterwerk.de/f/${f.published.slug}`);
    const fresh = await report(`https://trichterwerk.de/f/${f.published.slug}`);
    await database.db.update(contentReports).set({ status: "rejected", decidedAt: old, createdAt: old }).where(eq(contentReports.id, decided.id));
    await database.db.update(contentReports).set({ createdAt: old }).where(eq(contentReports.id, open.id));
    await database.db.update(contentReports).set({ status: "removed", decidedAt: new Date() }).where(eq(contentReports.id, fresh.id));
    await api.purgeContentReports();
    const left = await database.db.select({ id: contentReports.id }).from(contentReports).where(inArray(contentReports.id, [decided.id, open.id, fresh.id]));
    expect(left.map((r) => r.id).sort()).toEqual([open.id, fresh.id].sort());
  });

  it("anonymisiert unbearbeitete Meldungen nach 24 Monaten, statt sie zu löschen", async () => {
    const f = await fixture();
    const row = await report(`https://trichterwerk.de/f/${f.published.slug}`);
    await database.db.update(contentReports).set({ createdAt: new Date(Date.now() - 731 * 24 * 60 * 60 * 1000) }).where(eq(contentReports.id, row.id));
    await api.purgeContentReports();
    const [kept] = await database.db.select().from(contentReports).where(eq(contentReports.id, row.id));
    expect(kept).toMatchObject({ status: "received", reporterName: null, reporterEmail: null, explanation: row.explanation });
  });

  it("speichert nur Herkunft und Pfad und begrenzt Bestätigungen je Adresse", async () => {
    const f = await fixture();
    const row = await report(`https://trichterwerk.de/f/${f.published.slug}?email=privat@example.test#x`, { email: `limit-${f.suffix}@example.test` });
    expect(row.reportedUrl).toBe(`https://trichterwerk.de/f/${f.published.slug}`);
    expect(row.funnelId).toBe(f.published.id);
    expect(await api.receiptAllowed(`limit-${f.suffix}@example.test`)).toBe(true);
    for (let i = 0; i < 3; i++) await report("https://irgendwo.example.test/", { email: `limit-${f.suffix}@example.test` });
    expect(await api.receiptAllowed(`limit-${f.suffix}@example.test`)).toBe(false);
  });

  it("behält die Meldung, wenn der Funnel später gelöscht wird", async () => {
    const f = await fixture();
    const row = await report(`https://trichterwerk.de/f/${f.published.slug}`);
    await database.db.delete(funnels).where(eq(funnels.id, f.published.id));
    const [kept] = await database.db.select().from(contentReports).where(eq(contentReports.id, row.id));
    expect(kept).toMatchObject({ funnelId: null, reportedUrl: row.reportedUrl });
  });
});
