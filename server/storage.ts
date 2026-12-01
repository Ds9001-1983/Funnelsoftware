import { requiredDocumentVersion } from "@shared/funnel-document";
import { eq, desc, and, sql, gte, lt, inArray, isNull } from "drizzle-orm";
import { quizTemplateElement } from "@shared/quiz-template";
import { db } from "./db";
import { requestAccountErasure, type QueuedAccountErasure } from "./account-files";
import { accountErasurePending, assertRetentionEditable, committedFunnelKeys, committedRetentionKeys, lockErasureJournal, queueLeadErasure, type QueuedLeadErasure } from "./erasure-journal";
import { queueRecruitingEmails } from "./recruiting";
import { publishedDocument, writeFunnel } from "./funnel-revisions";
import { publicationLegalErrors } from "@shared/funnel-legal";
import { needsLayoutDocument } from "@shared/funnel-layout";
import { documentFromFunnel, type WriteControl } from "@shared/funnel-document";
import {
  users, funnels, funnelRevisions, leads, templates, analyticsEvents, passwordResetTokens,
  teams, teamMembers, apiKeys, domains, platformVisits, aiCredentials, emailLog,
  bugReports, funnelRecruitingConfigs,
  type User, type InsertUser, type Funnel, type InsertFunnel,
  type Lead, type InsertLead, type AnalyticsEvent, type Template,
  type FunnelPage, type Theme, type ABTest,
  type Team, type InsertTeam, type TeamMember, type ApiKey, type InsertApiKey,
  type Domain, type InsertPlatformVisit, type InsertAiCredential,
  type BugReport, type InsertBugReport, type BugReportStatus,
} from "@shared/schema";

// Resolve labels at read time so renaming a column never rewrites lead records.
const leadStageName = sql<string | null>`(
  SELECT stage->>'name'
  FROM ${funnelRecruitingConfigs}, jsonb_array_elements(${funnelRecruitingConfigs.stages}) AS stage
  WHERE ${funnelRecruitingConfigs.funnelId} = ${leads.funnelId}
    AND stage->>'id' = coalesce(${leads.stageId}, ${leads.status})
  LIMIT 1
)`;

type AiCredentialRow = typeof aiCredentials.$inferSelect;
import { scrypt, randomBytes, timingSafeEqual } from "crypto";
import { promisify } from "util";

const scryptAsync = promisify(scrypt);

// Password hashing utilities
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const buf = (await scryptAsync(password, salt, 64)) as Buffer;
  return `${buf.toString("hex")}.${salt}`;
}

export async function comparePasswords(supplied: string, stored: string): Promise<boolean> {
  const [hashedPassword, salt] = stored.split(".");
  const hashedPasswordBuf = Buffer.from(hashedPassword, "hex");
  const suppliedPasswordBuf = (await scryptAsync(supplied, salt, 64)) as Buffer;
  return timingSafeEqual(hashedPasswordBuf, suppliedPasswordBuf);
}

// Aggregierte Reichweiten-Statistik für das Betreiber-Dashboard.
export interface PlatformStats {
  totals: { visitors: number; pageviews: number; registrations: number };
  /**
   * Eindeutige Besucher je Funnel-Stufe. Reihenfolge = Absteigen im Funnel;
   * `accountCreated`, `trialStarted` und `purchased` entstehen ausschließlich
   * serverseitig und sind damit nicht von außen manipulierbar.
   */
  funnel: {
    landingViewed: number;
    ctaClicked: number;
    registerViewed: number;
    formStarted: number;
    accountCreated: number;
    trialStarted: number;
    purchased: number;
  };
  /** Wie viele Besucher der Meta-Pixel überhaupt sehen darf. */
  consent: { accepted: number; rejected: number };
  visitorsByDay: { day: string; visitors: number; pageviews: number }[];
  topPaths: { path: string; count: number }[];
  topReferrers: { host: string; count: number }[];
  topUtmSources: { source: string; count: number }[];
  /** Welcher CTA getragen hat: "hero" | "pricing" | "final". */
  ctaBreakdown: { label: string; count: number }[];
  byDevice: { device: string; visitors: number; registrations: number }[];
}

// Storage interface
export type FunnelCreateTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export interface IStorage {
  // Users
  getUser(id: number): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;
  getUserByStripeCustomerId(stripeCustomerId: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  updateStripeCustomerId(userId: number, stripeCustomerId: string): Promise<void>;
  updateSubscriptionFromStripe(userId: number, updates: {
    isPro?: boolean;
    subscriptionStatus?: string;
    subscriptionPlan?: string;
    stripeSubscriptionId?: string | null;
    subscriptionStartedAt?: Date | null;
    trialEndsAt?: Date | null;
  }): Promise<void>;

  // Free-Plan (siehe server/auth.ts:getUserPlan + server/scheduler.ts)
  countPublishedFunnels(userId: number, excludeFunnelId?: number): Promise<number>;
  demoteExtraPublishedFunnels(userId: number, keep?: number): Promise<{ id: number; name: string }[]>;
  getUsersForFreeDowngrade(): Promise<User[]>;
  markUserFree(userId: number): Promise<void>;

  // Partnerprogramm (25 % lifetime, manuelle Abrechnung über Admin-Übersicht)
  getUserByReferralCode(code: string): Promise<User | undefined>;
  ensureReferralCode(userId: number): Promise<string>;
  setReferredBy(userId: number, referrerId: number): Promise<void>;
  getReferredUsers(referrerId?: number): Promise<User[]>;
  getUsersByIds(ids: number[]): Promise<User[]>;

  // Lifecycle-Mails (server/scheduler.ts + Stripe-Webhook)
  tryLogEmail(userId: number, emailType: string, periodKey?: string): Promise<boolean>;
  countLeadsForUserSince(userId: number, since: Date): Promise<number>;
  getUsersForTrialEndingMail(from: Date, to: Date): Promise<User[]>;
  getInactiveUsersSince(cutoff: Date): Promise<User[]>;
  claimTeamInvites(email: string, userId: number): Promise<number>;

  // Fehlermeldungen aus dem Produkt ("Problem melden"-Widget)
  createBugReport(report: InsertBugReport & {
    userId: number;
    screenshotPath?: string | null;
    attachmentPath?: string | null;
  }): Promise<BugReport>;
  getBugReports(status: BugReportStatus | "all", limit: number, offset: number): Promise<{ reports: BugReport[]; total: number }>;
  getBugReport(id: number): Promise<BugReport | undefined>;
  setBugReportStatus(id: number, status: BugReportStatus): Promise<BugReport | undefined>;
  setBugReportEmailSent(id: number): Promise<void>;
  deleteBugReport(id: number): Promise<{ screenshotPath: string | null; attachmentPath: string | null } | undefined>;
  /** Meldungen mit Bildern, die älter als der Stichtag sind (Aufbewahrungsjob). */
  getBugReportsWithFilesBefore(cutoff: Date): Promise<{ id: number; screenshotPath: string | null; attachmentPath: string | null }[]>;
  clearBugReportFiles(ids: number[]): Promise<void>;
  deleteBugReportsBefore(cutoff: Date): Promise<number>;

  // Funnels
  getFunnels(userId: number): Promise<Funnel[]>;
  getFunnel(id: number, userId: number): Promise<Funnel | undefined>;
  getFunnelByUuid(uuid: string): Promise<Funnel | undefined>;
  getFunnelBySlug(slug: string): Promise<Funnel | undefined>;
  getFunnelBySlugOrUuid(identifier: string): Promise<Funnel | undefined>;
  isSlugAvailable(slug: string, excludeFunnelId?: number): Promise<boolean>;
  createFunnel(funnel: InsertFunnel, userId: number, outerTx?: FunnelCreateTx): Promise<Funnel>;
  updateFunnel(id: number, userId: number, funnel: Partial<Funnel>, control?: WriteControl, expectedUpdatedAt?: string): Promise<Funnel | undefined>;
  restoreFunnelRevision(id: number, userId: number, revisionId: number, control: WriteControl): Promise<Funnel | undefined>;
  unpublishRestoredFunnel(id: number, userId: number): Promise<void>;
  setCapiError(funnelId: number, error: string | null): Promise<void>;
  deleteFunnel(id: number, userId: number): Promise<boolean>;

  // Leads
  getLeads(userId: number): Promise<Lead[]>;
  getLeadsByFunnel(funnelId: number, userId: number): Promise<Lead[]>;
  getLead(id: number, userId: number): Promise<Lead | undefined>;
  createLead(lead: InsertLead, userId: number): Promise<Lead & { deduplicated?: boolean }>;
  findRecentLead(funnelId: number, email: string, withinMs: number): Promise<Lead | undefined>;
  updateLead(id: number, userId: number, lead: Partial<Lead>): Promise<Lead | undefined>;
  deleteLead(id: number, userId: number): Promise<boolean | QueuedLeadErasure>;
  // DSGVO-Betroffenenrechte (nach E-Mail, über alle Funnels des Owners)
  getLeadsByEmail(userId: number, email: string): Promise<Lead[]>;
  deleteLeadsByEmail(userId: number, email: string): Promise<number | QueuedLeadErasure>;

  // Analytics
  getAnalytics(funnelId: number): Promise<AnalyticsEvent[]>;
  createAnalyticsEvent(event: Omit<AnalyticsEvent, "id" | "timestamp">): Promise<AnalyticsEvent>;

  // Plattform-Reichweite (trichterwerk.de selbst, cookieless)
  createPlatformVisit(visit: InsertPlatformVisit): Promise<void>;
  getPlatformStats(days: number): Promise<PlatformStats>;

  // KI-Zugangsdaten (Bring-Your-Own-Key)
  getAiCredential(userId: number): Promise<AiCredentialRow | undefined>;
  upsertAiCredential(userId: number, data: Omit<InsertAiCredential, "userId">): Promise<void>;
  deleteAiCredential(userId: number): Promise<void>;
  touchAiCredentialTested(userId: number): Promise<void>;

  // Templates
  getTemplates(): Promise<Template[]>;
  getTemplate(id: number): Promise<Template | undefined>;
  seedTemplates(): Promise<void>;

  // Custom Domains
  listDomains(userId: number): Promise<Domain[]>;
  getDomain(id: number, userId: number): Promise<Domain | undefined>;
  getDomainByHostname(hostname: string): Promise<Domain | undefined>;
  getVerifiedDomainByFunnelId(funnelId: number): Promise<Domain | undefined>;
  createDomain(funnelId: number, userId: number, hostname: string): Promise<Domain>;
  markDomainVerified(id: number, userId: number): Promise<Domain | undefined>;
  deleteDomain(id: number, userId: number): Promise<boolean>;
}

// Database storage implementation
export class DatabaseStorage implements IStorage {
  // ============ USERS ============

  async getUser(id: number): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user && await accountErasurePending(user) ? { ...user, deletedAt: user.deletedAt ?? new Date(0) } : user;
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.username, username));
    return user;
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    // Case-insensitiv: "Max@Web.de" und "max@web.de" sind dieselbe Adresse —
    // sonst scheitern Login/Reset/Duplikat-Check an der Schreibweise.
    const [user] = await db.select().from(users)
      .where(sql`lower(${users.email}) = ${email.toLowerCase()}`);
    return user;
  }

  async getUserByStripeCustomerId(stripeCustomerId: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.stripeCustomerId, stripeCustomerId));
    return user;
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const hashedPassword = await hashPassword(insertUser.password);
    const [user] = await db.insert(users).values({
      ...insertUser,
      password: hashedPassword,
    }).returning();
    return user;
  }

  async updateStripeCustomerId(userId: number, stripeCustomerId: string): Promise<void> {
    await db.update(users)
      .set({ stripeCustomerId, updatedAt: new Date() })
      .where(eq(users.id, userId));
  }

  async updateSubscriptionFromStripe(userId: number, updates: {
    isPro?: boolean;
    subscriptionStatus?: string;
    subscriptionPlan?: string;
    stripeSubscriptionId?: string | null;
    subscriptionStartedAt?: Date | null;
    trialEndsAt?: Date | null;
  }): Promise<void> {
    await db.update(users)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(users.id, userId));
  }

  // ============ FREE-PLAN ============

  async countPublishedFunnels(userId: number, excludeFunnelId?: number): Promise<number> {
    const conditions = [
      eq(funnels.userId, userId),
      eq(funnels.status, "published"),
      sql`${funnels.deletedAt} IS NULL`,
    ];
    if (excludeFunnelId !== undefined) {
      conditions.push(sql`${funnels.id} <> ${excludeFunnelId}`);
    }
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(funnels)
      .where(and(...conditions));
    return row?.count ?? 0;
  }

  /**
   * Free-Downgrade: Alle veröffentlichten Funnels bis auf die `keep` zuletzt
   * aktualisierten auf "draft" setzen. Gibt die depublizierten Funnels zurück
   * (für Logging/Downgrade-Mail). Idempotent — beim zweiten Lauf ist nichts
   * mehr über dem Limit.
   */
  async demoteExtraPublishedFunnels(
    userId: number,
    keep: number = 1,
  ): Promise<{ id: number; name: string }[]> {
    const published = await db
      .select({ id: funnels.id, name: funnels.name })
      .from(funnels)
      .where(and(
        eq(funnels.userId, userId),
        eq(funnels.status, "published"),
        sql`${funnels.deletedAt} IS NULL`,
      ))
      .orderBy(desc(funnels.updatedAt));

    const extras = published.slice(keep);
    if (extras.length === 0) return [];

    await db.update(funnels)
      .set({ status: "draft", updatedAt: new Date() })
      .where(inArray(funnels.id, extras.map((e) => e.id)));

    return extras;
  }

  /** Kandidaten für die Free-Normalisierung (server/scheduler.ts): Trial vorbei
   *  (oder nie gestartet), kein Abo, Status noch nicht "free". Self-healing —
   *  erfasst beim Erst-Lauf auch Alt-Accounts mit Status expired/cancelled. */
  async getUsersForFreeDowngrade(): Promise<User[]> {
    return db.select().from(users).where(and(
      eq(users.isPro, false),
      eq(users.isAdmin, false),
      sql`${users.deletedAt} IS NULL`,
      sql`(${users.trialEndsAt} IS NULL OR ${users.trialEndsAt} < NOW())`,
      sql`${users.subscriptionStatus} <> 'free'`,
    ));
  }

  async markUserFree(userId: number): Promise<void> {
    await db.update(users)
      .set({ subscriptionStatus: "free", updatedAt: new Date() })
      .where(eq(users.id, userId));
  }

  // ============ PARTNERPROGRAMM ============

  async getUserByReferralCode(code: string): Promise<User | undefined> {
    const [user] = await db.select().from(users)
      .where(and(eq(users.referralCode, code), sql`${users.deletedAt} IS NULL`));
    return user;
  }

  /**
   * Liefert den Empfehlungscode des Nutzers — lazy generiert beim ersten
   * Abruf (erspart Backfill für Bestandsnutzer). Kollisions-Retry über den
   * Unique-Index; 8 Hex-Zeichen reichen bei dieser Nutzerzahl locker.
   */
  async ensureReferralCode(userId: number): Promise<string> {
    const [existing] = await db.select({ code: users.referralCode }).from(users)
      .where(eq(users.id, userId));
    if (existing?.code) return existing.code;

    for (let attempt = 0; attempt < 5; attempt++) {
      const code = randomBytes(4).toString("hex");
      try {
        const [row] = await db.update(users)
          .set({ referralCode: code, updatedAt: new Date() })
          .where(and(eq(users.id, userId), sql`${users.referralCode} IS NULL`))
          .returning({ code: users.referralCode });
        // Kein Update-Treffer: paralleler Request hat den Code gerade gesetzt.
        if (!row) {
          const [again] = await db.select({ code: users.referralCode }).from(users)
            .where(eq(users.id, userId));
          if (again?.code) return again.code;
          continue;
        }
        if (row.code) return row.code;
      } catch {
        // Unique-Kollision → nächster Versuch mit neuem Code
      }
    }
    throw new Error("Empfehlungscode konnte nicht generiert werden");
  }

  async setReferredBy(userId: number, referrerId: number): Promise<void> {
    await db.update(users)
      .set({ referredById: referrerId })
      .where(eq(users.id, userId));
  }

  /** Geworbene Nutzer — optional gefiltert auf EINEN Partner (Index
   *  users_referred_by_id_idx), damit /api/referral/me nicht die geworbenen
   *  Nutzer der gesamten Plattform lädt. */
  async getReferredUsers(referrerId?: number): Promise<User[]> {
    const conditions = [sql`${users.deletedAt} IS NULL`];
    if (referrerId !== undefined) {
      conditions.push(eq(users.referredById, referrerId));
    } else {
      conditions.push(sql`${users.referredById} IS NOT NULL`);
    }
    return db.select().from(users).where(and(...conditions));
  }

  /** Mehrere Nutzer in EINEM Query (Admin-Partnerübersicht statt N+1). */
  async getUsersByIds(ids: number[]): Promise<User[]> {
    if (ids.length === 0) return [];
    return db.select().from(users).where(inArray(users.id, ids));
  }

  // ============ LIFECYCLE-MAILS ============

  /**
   * Dedupe-Gate: true = dieser (userId, emailType, periodKey) wurde JETZT
   * protokolliert → Mail senden. false = schon vorhanden → nicht senden.
   * INSERT-first + Unique-Index macht das atomar (mehrinstanzsicher).
   */
  async tryLogEmail(userId: number, emailType: string, periodKey = ""): Promise<boolean> {
    const inserted = await db.insert(emailLog)
      .values({ userId, emailType, periodKey })
      .onConflictDoNothing()
      .returning({ id: emailLog.id });
    return inserted.length > 0;
  }

  /** Leads eines Owners seit Zeitpunkt (für die Lead-Limit-Mail des Free-Plans). */
  async countLeadsForUserSince(userId: number, since: Date): Promise<number> {
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(leads)
      .where(and(eq(leads.userId, userId), gte(leads.createdAt, since)));
    return row?.count ?? 0;
  }

  /** Trial endet im Fenster [from, to) — Fensterquery statt Punktabfrage,
   *  robust gegen verpasste Scheduler-Ticks. */
  async getUsersForTrialEndingMail(from: Date, to: Date): Promise<User[]> {
    return db.select().from(users).where(and(
      eq(users.isPro, false),
      eq(users.isAdmin, false),
      sql`${users.deletedAt} IS NULL`,
      gte(users.trialEndsAt, from),
      sql`${users.trialEndsAt} < ${to}`,
    ));
  }

  /** Länger als cutoff nicht eingeloggt (und alt genug, dass die Welcome-Phase
   *  vorbei ist) — Kandidaten für die einmalige Re-Engagement-Mail.
   *  Bewusst NUR Free-/Trial-Accounts mit verifizierter E-Mail: zahlende
   *  Set-and-forget-Kunden sollen keine "dein Account ist verwaist"-Mail
   *  bekommen, und unverifizierte Adressen keine Marketing-Mail (§ 7 UWG). */
  async getInactiveUsersSince(cutoff: Date): Promise<User[]> {
    return db.select().from(users).where(and(
      eq(users.isAdmin, false),
      eq(users.isPro, false),
      sql`${users.emailVerifiedAt} IS NOT NULL`,
      sql`${users.deletedAt} IS NULL`,
      sql`${users.createdAt} < ${cutoff}`,
      sql`(${users.lastLoginAt} IS NULL OR ${users.lastLoginAt} < ${cutoff})`,
    ));
  }

  /** Ausstehende Team-Einladungen (userId NULL) beim Registrieren übernehmen. */
  async claimTeamInvites(email: string, userId: number): Promise<number> {
    const result = await db.update(teamMembers)
      .set({ userId, acceptedAt: new Date() })
      .where(and(
        sql`lower(${teamMembers.invitedEmail}) = ${email.toLowerCase()}`,
        sql`${teamMembers.userId} IS NULL`,
      ))
      .returning({ id: teamMembers.id });
    return result.length;
  }

  // ============ FUNNELS ============

  async getFunnels(userId: number): Promise<Funnel[]> {
    const result = await db.select().from(funnels)
      .where(and(eq(funnels.userId, userId), sql`${funnels.deletedAt} IS NULL`))
      .orderBy(desc(funnels.updatedAt));

    return result.map(f => this.mapFunnelToResponse(f));
  }

  async getFunnel(id: number, userId: number): Promise<Funnel | undefined> {
    const [funnel] = await db.select().from(funnels)
      .where(and(eq(funnels.id, id), eq(funnels.userId, userId), sql`${funnels.deletedAt} IS NULL`));

    return funnel ? this.mapFunnelToResponse(funnel) : undefined;
  }

  async getFunnelByUuid(uuid: string): Promise<Funnel | undefined> {
    const [funnel] = await db.select().from(funnels)
      .where(and(eq(funnels.uuid, uuid), sql`${funnels.deletedAt} IS NULL`));
    if (funnel) { const owner = await this.getUser(funnel.userId); if (!owner || owner.deletedAt) return undefined; }
    return funnel ? publishedDocument(this.mapFunnelToResponse(funnel)) : undefined;
  }

  async getFunnelBySlug(slug: string): Promise<Funnel | undefined> {
    const [funnel] = await db.select().from(funnels)
      .where(and(eq(funnels.slug, slug), sql`${funnels.deletedAt} IS NULL`));
    if (funnel) { const owner = await this.getUser(funnel.userId); if (!owner || owner.deletedAt) return undefined; }
    return funnel ? publishedDocument(this.mapFunnelToResponse(funnel)) : undefined;
  }

  async getFunnelBySlugOrUuid(identifier: string): Promise<Funnel | undefined> {
    // UUID pattern: 8-4-4-4-12 hex chars
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(identifier);
    if (isUuid) {
      return this.getFunnelByUuid(identifier);
    }
    // Try slug first, fall back to UUID (in case of non-standard UUID format)
    const bySlug = await this.getFunnelBySlug(identifier);
    if (bySlug) return bySlug;
    return this.getFunnelByUuid(identifier);
  }

  async isSlugAvailable(slug: string, excludeFunnelId?: number): Promise<boolean> {
    const conditions = [eq(funnels.slug, slug), sql`${funnels.deletedAt} IS NULL`];
    if (excludeFunnelId) {
      conditions.push(sql`${funnels.id} != ${excludeFunnelId}`);
    }
    const [result] = await db.select({ count: sql<number>`count(*)` })
      .from(funnels)
      .where(and(...conditions));
    return Number(result?.count || 0) === 0;
  }

  /** Mit `outerTx` läuft die Anlage in einer umgebenden Transaktion (Funnel-Übergabe). */
  async createFunnel(insertFunnel: InsertFunnel, userId: number, outerTx?: FunnelCreateTx): Promise<Funnel> {
    const create = async (tx: FunnelCreateTx) => {
      const [funnel] = await tx.insert(funnels).values({
        userId,
        name: insertFunnel.name,
        description: insertFunnel.description || null,
        status: "draft",
        documentVersion: Math.max(insertFunnel.documentVersion ?? 1, requiredDocumentVersion(insertFunnel)),
        abTests: insertFunnel.abTests ?? [],
        pages: insertFunnel.pages || [],
        theme: insertFunnel.theme || {
          primaryColor: "#7C3AED",
          backgroundColor: "#ffffff",
          textColor: "#1a1a1a",
          fontFamily: "Inter",
        },
      }).returning();

      const mapped = this.mapFunnelToResponse(funnel);
      await tx.insert(funnelRevisions).values({ funnelId: funnel.id, version: 0, action: "initial", content: documentFromFunnel(mapped), actorId: userId });
      return mapped;
    };
    return outerTx ? create(outerTx) : db.transaction(create);
  }

  async restoreFunnelRevision(id: number, userId: number, revisionId: number, control: WriteControl): Promise<Funnel | undefined> {
    const row = await writeFunnel(id, userId, {}, control, revisionId);
    return row ? this.mapFunnelToResponse(row) : undefined;
  }

  async unpublishRestoredFunnel(id: number, userId: number): Promise<void> {
    await db.update(funnels).set({ status: "draft", updatedAt: new Date() }).where(and(eq(funnels.id, id), eq(funnels.userId, userId)));
  }

  async updateFunnel(id: number, userId: number, updates: Partial<Funnel>, control?: WriteControl, expectedUpdatedAt?: string): Promise<Funnel | undefined> {
    const row = await writeFunnel(id, userId, updates, control, undefined, expectedUpdatedAt);
    return row ? this.mapFunnelToResponse(row) : undefined;
  }

  /**
   * Speichert den letzten CAPI-Fehler am Funnel (null = letztes Event OK).
   * Server-verwaltet — nicht über updateFunnel/Client setzbar.
   */
  async setCapiError(funnelId: number, error: string | null): Promise<void> {
    await db.update(funnels)
      .set({ capiLastError: error, capiLastErrorAt: error ? new Date() : null })
      .where(eq(funnels.id, funnelId));
  }

  async deleteFunnel(id: number, userId: number): Promise<boolean> {
    // Soft-Delete: setze deletedAt statt physischem Löschen
    const result = await db.update(funnels)
      .set({ deletedAt: new Date() })
      .where(and(eq(funnels.id, id), eq(funnels.userId, userId), sql`${funnels.deletedAt} IS NULL`))
      .returning({ id: funnels.id });

    return result.length > 0;
  }

  private mapFunnelToResponse(funnel: typeof funnels.$inferSelect): Funnel {
    return {
      id: funnel.id,
      uuid: funnel.uuid,
      slug: funnel.slug,
      userId: funnel.userId,
      name: funnel.name,
      description: funnel.description,
      status: funnel.status as "draft" | "published" | "archived",
      documentVersion: funnel.documentVersion,
      editVersion: funnel.editVersion,
      editorProtocol: funnel.editorProtocol,
      publishedRevisionId: funnel.publishedRevisionId,
      pages: funnel.pages as FunnelPage[],
      theme: funnel.theme as Theme,
      abTests: (funnel.abTests as ABTest[] | null) ?? [],
      webhookUrl: funnel.webhookUrl,
      webhookEnabled: funnel.webhookEnabled,
      webhookSecret: funnel.webhookSecret,
      gtmId: funnel.gtmId,
      // CAPI-Felder müssen zurückgelesen werden, sonst feuert das Lead-Tracking
      // nie. metaCapiToken ist ein Secret — die öffentlichen Funnel-Routen
      // bauen ihre Antwort eigenständig zusammen und geben den Token NICHT aus;
      // nur der authentifizierte Owner sieht ihn (wie im Editor, type=password).
      metaPixelId: funnel.metaPixelId,
      metaCapiToken: funnel.metaCapiToken,
      capiEnabled: funnel.capiEnabled,
      capiLastError: funnel.capiLastError,
      capiLastErrorAt: funnel.capiLastErrorAt ? funnel.capiLastErrorAt.toISOString() : null,
      impressumUrl: funnel.impressumUrl,
      datenschutzUrl: funnel.datenschutzUrl,
      ogImageUrl: funnel.ogImageUrl,
      views: funnel.views,
      leads: funnel.leads,
      createdAt: funnel.createdAt.toISOString(),
      updatedAt: funnel.updatedAt.toISOString(),
      moderationBlockedAt: funnel.moderationBlockedAt?.toISOString() ?? null,
    };
  }

  // ============ LEADS ============

  async getLeads(userId: number): Promise<Lead[]> {
    const result = await db
      .select({
        lead: leads,
        funnelName: funnels.name,
        stageName: leadStageName,
      })
      .from(leads)
      .leftJoin(funnels, eq(leads.funnelId, funnels.id))
      .where(eq(leads.userId, userId))
      .orderBy(desc(leads.createdAt));

    const pending = await committedRetentionKeys();
    return result.map(r => ({ ...this.mapLeadToResponse(r.lead, r.funnelName), stageName: r.stageName ?? undefined, erasureRequested: pending.has(r.lead.uuid) }));
  }

  async getLeadsByFunnel(funnelId: number, userId: number): Promise<Lead[]> {
    const result = await db
      .select({
        lead: leads,
        funnelName: funnels.name,
        stageName: leadStageName,
      })
      .from(leads)
      .leftJoin(funnels, eq(leads.funnelId, funnels.id))
      .where(and(eq(leads.funnelId, funnelId), eq(leads.userId, userId)))
      .orderBy(desc(leads.createdAt));

    const pending = await committedRetentionKeys();
    return result.map(r => ({ ...this.mapLeadToResponse(r.lead, r.funnelName), stageName: r.stageName ?? undefined, erasureRequested: pending.has(r.lead.uuid) }));
  }

  async getLead(id: number, userId: number): Promise<Lead | undefined> {
    const [result] = await db
      .select({
        lead: leads,
        funnelName: funnels.name,
        stageName: leadStageName,
      })
      .from(leads)
      .leftJoin(funnels, eq(leads.funnelId, funnels.id))
      .where(and(eq(leads.id, id), eq(leads.userId, userId)));

    const pending = await committedRetentionKeys();
    return result ? { ...this.mapLeadToResponse(result.lead, result.funnelName), stageName: result.stageName ?? undefined, erasureRequested: pending.has(result.lead.uuid) } : undefined;
  }

  /**
   * Findet einen kürzlich angelegten Lead mit gleicher E-Mail auf demselben
   * Funnel (Idempotenz gegen Doppel-Submit). Gibt undefined zurück, wenn keiner
   * im Zeitfenster existiert.
   */
  async findRecentLead(funnelId: number, email: string, withinMs: number): Promise<Lead | undefined> {
    const since = new Date(Date.now() - withinMs);
    const [row] = await db.select().from(leads)
      .where(and(eq(leads.funnelId, funnelId), eq(leads.email, email), gte(leads.createdAt, since)))
      .orderBy(desc(leads.createdAt))
      .limit(1);
    return row ? this.mapLeadToResponse(row) : undefined;
  }

  async createLead(insertLead: InsertLead, userId: number): Promise<Lead & { deduplicated?: boolean }> {
    // Transaction: Lead erstellen + Counter erhöhen atomar
    return await db.transaction(async (tx) => {
      // Match account-erasure ordering: account before funnel. Taking the FK
      // key-share lock first avoids a cycle with the account cascade.
      const [owner] = await tx.select().from(users).where(and(eq(users.id, userId), isNull(users.deletedAt))).for("key share");
      if (!owner || await accountErasurePending(owner)) throw new Error("Konto nicht mehr verfügbar");
      // A public request may have read the funnel before it was soft-deleted.
      // Serialize against final removal before inserting any dependent data.
      const [available] = await tx.select({ id: funnels.id }).from(funnels).where(and(eq(funnels.id, insertLead.funnelId), eq(funnels.userId, userId), isNull(funnels.deletedAt))).for("update");
      if (!available) throw new Error("Funnel nicht mehr verfügbar");
      // Serialisiert Wiederholungen derselben Bewerbung; die bisherige
      // Vorabprüfung allein war bei parallelen Formular-Requests nicht atomar.
      if (insertLead.email) {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`lead:${insertLead.funnelId}:${insertLead.email.trim().toLowerCase()}`}))`);
        const [recent] = await tx.select().from(leads).where(and(
          eq(leads.funnelId, insertLead.funnelId),
          sql`lower(${leads.email}) = ${insertLead.email.trim().toLowerCase()}`,
          gte(leads.createdAt, new Date(Date.now() - 30_000)),
        )).limit(1);
        if (recent) return { ...this.mapLeadToResponse(recent), deduplicated: true };
      }
      const [lead] = await tx.insert(leads).values({
        ...insertLead,
        userId,
        status: "new",
        // Einwilligungsnachweis explizit persistieren (Art. 7 Abs. 1 DSGVO)
        marketingConsent: insertLead.marketingConsent ?? false,
        consentAt: insertLead.marketingConsent ? new Date() : null,
      }).returning();

      // Increment leads count on funnel
      await tx.update(funnels)
        .set({ leads: sql`${funnels.leads} + 1` })
        .where(eq(funnels.id, insertLead.funnelId));

      // Get funnel name
      const [funnel] = await tx.select({ name: funnels.name })
        .from(funnels)
        .where(eq(funnels.id, insertLead.funnelId));

      await queueRecruitingEmails(tx, lead, "created");
      return this.mapLeadToResponse(lead, funnel?.name);
    });
  }

  async updateLead(id: number, userId: number, updates: Partial<Lead>): Promise<Lead | undefined> {
    const updateData: Record<string, any> = {};
    if (updates.name !== undefined) updateData.name = updates.name;
    if (updates.email !== undefined) updateData.email = updates.email;
    if (updates.phone !== undefined) updateData.phone = updates.phone;
    if (updates.company !== undefined) updateData.company = updates.company;
    if (updates.message !== undefined) updateData.message = updates.message;
    if (updates.answers !== undefined) updateData.answers = updates.answers;
    // Status transitions must use changeRecruitingStage (history and closure date).
    if (updates.status !== undefined) throw new Error("Use changeRecruitingStage for status changes");
    if (updates.source !== undefined) updateData.source = updates.source;

    // Leerer Body: Drizzle wirft bei .set({}) "No values to set" (500er) —
    // stattdessen den unveränderten Lead zurückgeben.
    if (Object.keys(updateData).length === 0) {
      return this.getLead(id, userId);
    }

    return db.transaction(async tx => {
      await lockErasureJournal(tx);
      const [current] = await tx.select().from(leads).where(and(eq(leads.id, id), eq(leads.userId, userId))).for("update");
      if (!current) return undefined;
      await assertRetentionEditable(current.uuid);
      const [lead] = await tx.update(leads).set(updateData).where(eq(leads.id, id)).returning();
      const [funnel] = await tx.select({ name: funnels.name }).from(funnels).where(eq(funnels.id, lead.funnelId));
      return this.mapLeadToResponse(lead, funnel?.name);
    });
  }

  async deleteLead(id: number, userId: number): Promise<boolean | QueuedLeadErasure> {
    return await db.transaction(async (tx) => {
      await lockErasureJournal(tx);
      const selected = await tx.select({ uuid: leads.uuid }).from(leads)
        .where(and(eq(leads.id, id), eq(leads.userId, userId))).for("update");
      if (!selected.length) return false;
      const queued = await queueLeadErasure(tx, selected.map(lead => lead.uuid));
      if (queued) return queued;
      const result = await tx.delete(leads)
        .where(and(eq(leads.id, id), eq(leads.userId, userId)))
        .returning({ id: leads.id, funnelId: leads.funnelId });

      if (result.length === 0) return false;

      // Decrement leads count on funnel
      await tx.update(funnels)
        .set({ leads: sql`GREATEST(${funnels.leads} - 1, 0)` })
        .where(eq(funnels.id, result[0].funnelId));

      return true;
    });
  }

  // DSGVO Art. 20 (Datenportabilität): alle Lead-Daten zu einer E-Mail des Owners.
  async getLeadsByEmail(userId: number, email: string): Promise<Lead[]> {
    const result = await db
      .select({ lead: leads, funnelName: funnels.name })
      .from(leads)
      .leftJoin(funnels, eq(leads.funnelId, funnels.id))
      .where(and(eq(leads.userId, userId), sql`lower(btrim(${leads.email})) = lower(${email.trim()})`))
      .orderBy(desc(leads.createdAt));
    const pending = await committedRetentionKeys();
    return result.map(r => ({ ...this.mapLeadToResponse(r.lead, r.funnelName), erasureRequested: pending.has(r.lead.uuid) }));
  }

  // Owner-scoped manual erasure: queue exact identities when a journal exists.
  // No match is successful (0); counters change only when execution completes.
  async deleteLeadsByEmail(userId: number, email: string): Promise<number | QueuedLeadErasure> {
    return await db.transaction(async (tx) => {
      await lockErasureJournal(tx);
      const selected = await tx.select({ id: leads.id, uuid: leads.uuid }).from(leads)
        .where(and(eq(leads.userId, userId), sql`lower(btrim(${leads.email})) = lower(${email.trim()})`))
        .orderBy(leads.id).for("update");
      if (!selected.length) return 0;
      const queued = await queueLeadErasure(tx, selected.map(lead => lead.uuid));
      if (queued) return queued;
      const deleted = await tx.delete(leads)
        .where(inArray(leads.id, selected.map(lead => lead.id)))
        .returning({ funnelId: leads.funnelId });
      if (deleted.length === 0) return 0;

      const perFunnel = new Map<number, number>();
      for (const r of deleted) perFunnel.set(r.funnelId, (perFunnel.get(r.funnelId) ?? 0) + 1);
      for (const [funnelId, count] of Array.from(perFunnel.entries())) {
        await tx.update(funnels)
          .set({ leads: sql`GREATEST(${funnels.leads} - ${count}, 0)` })
          .where(eq(funnels.id, funnelId));
      }
      return deleted.length;
    });
  }

  private mapLeadToResponse(lead: typeof leads.$inferSelect, funnelName?: string | null): Lead {
    return {
      id: lead.id,
      uuid: lead.uuid,
      funnelId: lead.funnelId,
      userId: lead.userId,
      funnelName: funnelName || undefined,
      name: lead.name,
      email: lead.email,
      phone: lead.phone,
      company: lead.company,
      message: lead.message,
      answers: lead.answers as Record<string, any> | null,
      answerSnapshot: lead.answerSnapshot,
      status: lead.status as "new" | "contacted" | "qualified" | "converted" | "lost",
      stageId: lead.stageId,
      stageVersion: lead.stageVersion,
      closedAt: lead.closedAt?.toISOString() ?? null,
      source: lead.source,
      marketingConsent: lead.marketingConsent,
      consentAt: lead.consentAt ? lead.consentAt.toISOString() : null,
      consentVersion: lead.consentVersion,
      createdAt: lead.createdAt.toISOString(),
    };
  }

  // ============ ANALYTICS ============

  async getAnalytics(funnelId: number): Promise<AnalyticsEvent[]> {
    const result = await db.select().from(analyticsEvents)
      .where(eq(analyticsEvents.funnelId, funnelId))
      .orderBy(desc(analyticsEvents.timestamp));

    return result.map(e => ({
      id: e.id,
      funnelId: e.funnelId,
      eventType: e.eventType as "view" | "pageView" | "click" | "submit" | "complete",
      pageId: e.pageId,
      metadata: e.metadata as Record<string, any> | null,
      timestamp: e.timestamp.toISOString(),
    }));
  }

  async createAnalyticsEvent(event: Omit<AnalyticsEvent, "id" | "timestamp">): Promise<AnalyticsEvent> {
    const [result] = await db.insert(analyticsEvents).values({
      funnelId: event.funnelId,
      eventType: event.eventType,
      pageId: event.pageId || null,
      metadata: event.metadata || {},
    }).returning();

    // Update views count if it's a view event
    if (event.eventType === "view") {
      await db.update(funnels)
        .set({ views: sql`${funnels.views} + 1` })
        .where(eq(funnels.id, event.funnelId));
    }

    return {
      id: result.id,
      funnelId: result.funnelId,
      eventType: result.eventType as "view" | "pageView" | "click" | "submit" | "complete",
      pageId: result.pageId,
      metadata: result.metadata as Record<string, any> | null,
      timestamp: result.timestamp.toISOString(),
    };
  }

  // ============ PLATTFORM-REICHWEITE (cookieless) ============

  async createPlatformVisit(visit: InsertPlatformVisit): Promise<void> {
    await db.insert(platformVisits).values(visit);
  }

  async getPlatformStats(days: number): Promise<PlatformStats> {
    // Zeitfenster in JS berechnen (kein SQL-Interval-String → keine Injektion).
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    // Besucher IMMER nur aus 'pageview' zählen.
    //
    // Ohne diesen Filter zählte jeder Ereignistyp mit. Der visitorHash eines
    // 'register'-Events entsteht aus der IP der Server-Anfrage, der eines
    // 'pageview' aus der IP des Beacons — wechselt die IP zwischendurch (Mobilfunk,
    // Proxy), wird ein Mensch zu zwei Besuchern. Mit den serverseitigen
    // Webhook-Events ('trial_started', 'purchase'), die einen synthetischen Hash
    // ohne Request-Kontext tragen, wäre daraus ein systematischer Fehler geworden.
    const visitorCount = sql<number>`count(DISTINCT ${platformVisits.visitorHash}) FILTER (WHERE ${platformVisits.eventType} = 'pageview')`;

    const [totals] = await db.select({
      visitors: visitorCount,
      pageviews: sql<number>`count(*) FILTER (WHERE ${platformVisits.eventType} = 'pageview')`,
      registrations: sql<number>`count(*) FILTER (WHERE ${platformVisits.eventType} = 'register')`,
    }).from(platformVisits).where(gte(platformVisits.timestamp, since));

    const byDay = await db.select({
      day: sql<string>`to_char(date_trunc('day', ${platformVisits.timestamp}), 'YYYY-MM-DD')`,
      visitors: visitorCount,
      pageviews: sql<number>`count(*) FILTER (WHERE ${platformVisits.eventType} = 'pageview')`,
    }).from(platformVisits)
      .where(gte(platformVisits.timestamp, since))
      .groupBy(sql`date_trunc('day', ${platformVisits.timestamp})`)
      .orderBy(sql`date_trunc('day', ${platformVisits.timestamp})`);

    // Der eigentliche Funnel — eindeutige Besucher je Stufe, damit
    // Mehrfach-Events einer Person die Quote nicht verzerren. Das ist die
    // Auswertung, die bei der Meta-Kampagne gefehlt hat: sichtbar war nur
    // „Besucher" und „Registrierungen", nicht die Stufe dazwischen, an der 98 %
    // verloren gingen.
    const step = (eventType: string, path?: string) => {
      const cond = path
        ? sql`${platformVisits.eventType} = ${eventType} AND ${platformVisits.path} = ${path}`
        : sql`${platformVisits.eventType} = ${eventType}`;
      return sql<number>`count(DISTINCT ${platformVisits.visitorHash}) FILTER (WHERE ${cond})`;
    };

    const [funnel] = await db.select({
      landingViewed: step("pageview", "/"),
      ctaClicked: step("cta_click"),
      registerViewed: step("pageview", "/register"),
      formStarted: step("form_start"),
      accountCreated: step("register"),
      trialStarted: step("trial_started"),
      purchased: step("purchase"),
    }).from(platformVisits).where(gte(platformVisits.timestamp, since));

    // Einwilligungsquote — sagt, welchen Anteil der Besucher der Meta-Pixel
    // überhaupt sehen kann. Ohne diese Zahl ist jede Pixel-Statistik unlesbar.
    const [consent] = await db.select({
      accepted: sql<number>`count(*) FILTER (WHERE ${platformVisits.eventType} = 'consent_accept')`,
      rejected: sql<number>`count(*) FILTER (WHERE ${platformVisits.eventType} = 'consent_reject')`,
    }).from(platformVisits).where(gte(platformVisits.timestamp, since));

    const ctaBreakdown = await db.select({
      label: sql<string>`coalesce(${platformVisits.label}, 'unbekannt')`,
      count: sql<number>`count(*)`,
    }).from(platformVisits)
      .where(and(eq(platformVisits.eventType, "cta_click"), gte(platformVisits.timestamp, since)))
      .groupBy(sql`coalesce(${platformVisits.label}, 'unbekannt')`)
      .orderBy(desc(sql`count(*)`))
      .limit(10);

    const byDevice = await db.select({
      device: sql<string>`coalesce(${platformVisits.deviceClass}, 'unbekannt')`,
      visitors: sql<number>`count(DISTINCT ${platformVisits.visitorHash}) FILTER (WHERE ${platformVisits.eventType} = 'pageview')`,
      registrations: sql<number>`count(*) FILTER (WHERE ${platformVisits.eventType} = 'register')`,
    }).from(platformVisits)
      .where(gte(platformVisits.timestamp, since))
      .groupBy(sql`coalesce(${platformVisits.deviceClass}, 'unbekannt')`)
      .orderBy(desc(sql`count(DISTINCT ${platformVisits.visitorHash}) FILTER (WHERE ${platformVisits.eventType} = 'pageview')`));

    const topPaths = await db.select({
      path: platformVisits.path,
      count: sql<number>`count(*)`,
    }).from(platformVisits)
      .where(and(eq(platformVisits.eventType, "pageview"), gte(platformVisits.timestamp, since)))
      .groupBy(platformVisits.path)
      .orderBy(desc(sql`count(*)`))
      .limit(10);

    const topReferrers = await db.select({
      host: sql<string>`${platformVisits.referrerHost}`,
      count: sql<number>`count(*)`,
    }).from(platformVisits)
      .where(and(sql`${platformVisits.referrerHost} IS NOT NULL`, gte(platformVisits.timestamp, since)))
      .groupBy(platformVisits.referrerHost)
      .orderBy(desc(sql`count(*)`))
      .limit(10);

    const topUtmSources = await db.select({
      source: sql<string>`${platformVisits.utmSource}`,
      count: sql<number>`count(*)`,
    }).from(platformVisits)
      .where(and(sql`${platformVisits.utmSource} IS NOT NULL`, gte(platformVisits.timestamp, since)))
      .groupBy(platformVisits.utmSource)
      .orderBy(desc(sql`count(*)`))
      .limit(10);

    return {
      totals: {
        visitors: Number(totals?.visitors || 0),
        pageviews: Number(totals?.pageviews || 0),
        registrations: Number(totals?.registrations || 0),
      },
      funnel: {
        landingViewed: Number(funnel?.landingViewed || 0),
        ctaClicked: Number(funnel?.ctaClicked || 0),
        registerViewed: Number(funnel?.registerViewed || 0),
        formStarted: Number(funnel?.formStarted || 0),
        accountCreated: Number(funnel?.accountCreated || 0),
        trialStarted: Number(funnel?.trialStarted || 0),
        purchased: Number(funnel?.purchased || 0),
      },
      consent: {
        accepted: Number(consent?.accepted || 0),
        rejected: Number(consent?.rejected || 0),
      },
      visitorsByDay: byDay.map(r => ({ day: String(r.day), visitors: Number(r.visitors), pageviews: Number(r.pageviews) })),
      topPaths: topPaths.map(r => ({ path: String(r.path), count: Number(r.count) })),
      topReferrers: topReferrers.map(r => ({ host: String(r.host), count: Number(r.count) })),
      topUtmSources: topUtmSources.map(r => ({ source: String(r.source), count: Number(r.count) })),
      ctaBreakdown: ctaBreakdown.map(r => ({ label: String(r.label), count: Number(r.count) })),
      byDevice: byDevice.map(r => ({ device: String(r.device), visitors: Number(r.visitors), registrations: Number(r.registrations) })),
    };
  }

  // ============ KI-ZUGANGSDATEN (Bring-Your-Own-Key) ============

  async getAiCredential(userId: number): Promise<AiCredentialRow | undefined> {
    const [row] = await db.select().from(aiCredentials).where(eq(aiCredentials.userId, userId));
    return row;
  }

  async upsertAiCredential(userId: number, data: Omit<InsertAiCredential, "userId">): Promise<void> {
    await db.insert(aiCredentials)
      .values({ userId, ...data })
      .onConflictDoUpdate({
        target: aiCredentials.userId,
        // Key/Modell geändert → testedAt zurücksetzen (Verbindung neu prüfen).
        set: { ...data, testedAt: null, updatedAt: new Date() },
      });
  }

  async deleteAiCredential(userId: number): Promise<void> {
    await db.delete(aiCredentials).where(eq(aiCredentials.userId, userId));
  }

  async touchAiCredentialTested(userId: number): Promise<void> {
    await db.update(aiCredentials).set({ testedAt: new Date() }).where(eq(aiCredentials.userId, userId));
  }

  // ============ TEMPLATES ============

  async getTemplates(): Promise<Template[]> {
    const result = await db.select().from(templates);
    return result.map(t => this.mapTemplateToResponse(t));
  }

  async getTemplate(id: number): Promise<Template | undefined> {
    const [template] = await db.select().from(templates).where(eq(templates.id, id));
    return template ? this.mapTemplateToResponse(template) : undefined;
  }

  private mapTemplateToResponse(template: typeof templates.$inferSelect): Template {
    return {
      id: template.id,
      uuid: template.uuid,
      name: template.name,
      description: template.description,
      category: template.category as "leads" | "sales" | "recruiting" | "webinar" | "quiz",
      thumbnail: template.thumbnail,
      pages: template.pages as FunnelPage[],
      theme: template.theme as Theme,
      createdAt: template.createdAt.toISOString(),
    };
  }

  // Restore soft-deleted funnel
  async restoreFunnel(id: number, userId: number): Promise<boolean> {
    return db.transaction(async tx => {
      await lockErasureJournal(tx);
      const [funnel] = await tx.select().from(funnels).where(and(eq(funnels.id, id), eq(funnels.userId, userId), sql`${funnels.deletedAt} IS NOT NULL`)).for("update");
      if (!funnel || (await committedFunnelKeys()).has(funnel.uuid)) return false;
      // Restoring a deleted live funnel exposes its published snapshot again,
      // not its current draft. Incomplete historical snapshots return offline.
      let restoreAsDraft = false;
      if (funnel.status === "published") {
        const [revision] = funnel.publishedRevisionId ? await tx.select().from(funnelRevisions)
          .where(and(eq(funnelRevisions.id, funnel.publishedRevisionId), eq(funnelRevisions.funnelId, id))) : [];
        const content = revision?.content as { impressumUrl?: string | null; datenschutzUrl?: string | null } | undefined;
        restoreAsDraft = funnel.publishedRevisionId || funnel.editorProtocol
          ? !content || publicationLegalErrors(content).length > 0
          : publicationLegalErrors(funnel).length > 0;
      }
      await tx.update(funnels).set({ deletedAt: null, ...(restoreAsDraft ? { status: "draft" } : {}) }).where(eq(funnels.id, id));
      return true;
    });
  }

  // Email Verification
  async verifyEmail(token: string): Promise<User | undefined> {
    const [user] = await db.select()
      .from(users)
      .where(and(
        eq(users.emailVerificationToken, token),
        sql`${users.emailVerifiedAt} IS NULL`
      ));

    if (!user) return undefined;

    await db.update(users)
      .set({
        emailVerifiedAt: new Date(),
        emailVerificationToken: null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id));

    return user;
  }

  // Update email verification token (for resend)
  async updateEmailVerificationToken(userId: number, token: string): Promise<void> {
    await db.update(users)
      .set({ emailVerificationToken: token, updatedAt: new Date() })
      .where(eq(users.id, userId));
  }

  // Password Reset Tokens
  async createPasswordResetToken(userId: number): Promise<string> {
    const token = randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 Stunde

    await db.insert(passwordResetTokens).values({
      userId,
      token,
      expiresAt,
    });

    return token;
  }

  async validatePasswordResetToken(token: string): Promise<number | null> {
    const [result] = await db.select()
      .from(passwordResetTokens)
      .where(and(
        eq(passwordResetTokens.token, token),
        sql`${passwordResetTokens.expiresAt} > NOW()`,
        sql`${passwordResetTokens.usedAt} IS NULL`
      ));

    return result ? result.userId : null;
  }

  async markTokenUsed(token: string): Promise<void> {
    await db.update(passwordResetTokens)
      .set({ usedAt: new Date() })
      .where(eq(passwordResetTokens.token, token));
  }

  async updateUserPassword(userId: number, hashedPassword: string): Promise<void> {
    await db.update(users)
      .set({ password: hashedPassword, updatedAt: new Date() })
      .where(eq(users.id, userId));
  }

  // Seed templates if they don't exist
  async seedTemplates(): Promise<void> {
    const existingTemplates = await db.select({ id: templates.id }).from(templates).limit(1);
    if (existingTemplates.length > 0) return;

    const defaultTemplates = [
      {
        name: "Lead-Generierung",
        description: "Sammle qualifizierte Leads mit einem mehrstufigen Funnel",
        category: "leads",
        thumbnail: "/templates/lead-gen.png",
        pages: [
          { id: "page-1", type: "welcome", title: "Bereit für mehr Kunden?", subtitle: "Entdecke, wie wir dein Business auf das nächste Level bringen", elements: [], buttonText: "Jetzt starten", backgroundColor: "#7C3AED" },
          { id: "page-2", type: "question", title: "Was ist deine größte Herausforderung?", elements: [], buttonText: "Weiter" },
          { id: "page-3", type: "contact", title: "Lass uns sprechen!", subtitle: "Trage deine Kontaktdaten ein", elements: [{ id: "el-1", type: "input", placeholder: "Dein Name", required: true }, { id: "el-2", type: "input", placeholder: "Deine E-Mail", required: true }, { id: "el-3", type: "input", placeholder: "Deine Telefonnummer" }], buttonText: "Absenden" },
          { id: "page-4", type: "thankyou", title: "Vielen Dank!", subtitle: "Wir melden uns innerhalb von 24 Stunden bei dir", elements: [] },
        ],
        theme: { primaryColor: "#7C3AED", backgroundColor: "#ffffff", textColor: "#1a1a1a", fontFamily: "Inter" },
      },
      {
        name: "Webinar-Anmeldung",
        description: "Maximiere die Anmeldungen für dein Webinar",
        category: "webinar",
        thumbnail: "/templates/webinar.png",
        pages: [
          { id: "page-1", type: "welcome", title: "Kostenloses Webinar", subtitle: "Lerne die Geheimnisse erfolgreicher Unternehmer", elements: [], buttonText: "Jetzt anmelden", backgroundColor: "#2563EB" },
          { id: "page-2", type: "contact", title: "Sichere dir deinen Platz", elements: [{ id: "el-1", type: "input", placeholder: "Dein Name", required: true }, { id: "el-2", type: "input", placeholder: "Deine E-Mail", required: true }], buttonText: "Platz reservieren" },
          { id: "page-3", type: "thankyou", title: "Du bist dabei!", subtitle: "Check deine E-Mails für den Zugangslink", elements: [] },
        ],
        theme: { primaryColor: "#2563EB", backgroundColor: "#ffffff", textColor: "#1a1a1a", fontFamily: "Inter" },
      },
      {
        name: "Interaktives Quiz",
        description: "Qualifiziere Leads mit einem unterhaltsamen Quiz",
        category: "quiz",
        thumbnail: "/templates/quiz.png",
        // Quiz-Element aus shared/quiz-template.ts — eine Quelle für Client-
        // Templates und diesen Seed, damit Fragen/Scoring nicht driften.
        pages: [
          { id: "page-1", type: "welcome", title: "Finde heraus, welcher Typ du bist!", subtitle: "Beantworte 3 kurze Fragen", elements: [], buttonText: "Quiz starten", backgroundColor: "#10B981" },
          { id: "page-2", type: "question", title: "Das Persönlichkeits-Quiz", elements: [quizTemplateElement], buttonText: "Weiter" },
          { id: "page-3", type: "contact", title: "Fast geschafft!", subtitle: "Wohin sollen wir dein Ergebnis senden?", elements: [{ id: "el-1", type: "input", placeholder: "Deine E-Mail", required: true }], buttonText: "Ergebnis anzeigen" },
          { id: "page-4", type: "thankyou", title: "Dein Ergebnis ist da!", subtitle: "Wir senden dir die Details per E-Mail", elements: [] },
        ],
        theme: { primaryColor: "#10B981", backgroundColor: "#ffffff", textColor: "#1a1a1a", fontFamily: "Inter" },
      },
      {
        name: "Schnell-Bewerbung",
        description: "Finde Top-Talente mit einem mobilen Bewerbungs-Funnel",
        category: "recruiting",
        thumbnail: "/templates/recruiting.png",
        pages: [
          { id: "page-1", type: "welcome", title: "Werde Teil unseres Teams!", subtitle: "Bewirb dich in unter 2 Minuten", elements: [], buttonText: "Jetzt bewerben", backgroundColor: "#F59E0B" },
          { id: "page-2", type: "question", title: "Welche Position interessiert dich?", elements: [{ id: "el-1", type: "radio", options: ["Vertrieb", "Marketing", "Entwicklung", "Kundenservice"] }], buttonText: "Weiter" },
          { id: "page-3", type: "question", title: "Wie viel Erfahrung bringst du mit?", elements: [{ id: "el-1", type: "radio", options: ["0-1 Jahre", "2-5 Jahre", "5+ Jahre"] }], buttonText: "Weiter" },
          { id: "page-4", type: "contact", title: "Deine Kontaktdaten", elements: [{ id: "el-1", type: "input", placeholder: "Dein Name", required: true }, { id: "el-2", type: "input", placeholder: "Deine E-Mail", required: true }, { id: "el-3", type: "input", placeholder: "Deine Telefonnummer", required: true }, { id: "el-4", type: "textarea", placeholder: "Erzähl uns kurz von dir..." }], buttonText: "Bewerbung absenden" },
          { id: "page-5", type: "thankyou", title: "Bewerbung erhalten!", subtitle: "Wir melden uns in den nächsten Tagen bei dir", elements: [] },
        ],
        theme: { primaryColor: "#F59E0B", backgroundColor: "#ffffff", textColor: "#1a1a1a", fontFamily: "Inter" },
      },
      {
        name: "Produkt-Launch",
        description: "Verkaufe dein Produkt mit einem überzeugenden Funnel",
        category: "sales",
        thumbnail: "/templates/sales.png",
        pages: [
          { id: "page-1", type: "welcome", title: "Exklusiver Zugang", subtitle: "Sichere dir unser neues Produkt zum Einführungspreis", elements: [], buttonText: "Mehr erfahren", backgroundColor: "#DC2626" },
          { id: "page-2", type: "multiChoice", title: "Was interessiert dich am meisten?", elements: [{ id: "el-1", type: "radio", options: ["Zeitersparnis", "Kostensenkung", "Qualitätssteigerung", "Automatisierung"] }], buttonText: "Weiter" },
          { id: "page-3", type: "contact", title: "Sichere dir deinen Platz", elements: [{ id: "el-1", type: "input", placeholder: "Dein Name", required: true }, { id: "el-2", type: "input", placeholder: "Deine E-Mail", required: true }], buttonText: "Zugang sichern" },
          { id: "page-4", type: "thankyou", title: "Perfekt!", subtitle: "Prüfe deine E-Mails für exklusive Infos", elements: [], showConfetti: true },
        ],
        theme: { primaryColor: "#DC2626", backgroundColor: "#ffffff", textColor: "#1a1a1a", fontFamily: "Inter" },
      },
    ];

    await db.insert(templates).values(defaultTemplates);
    console.log("Default templates seeded successfully");
  }

  // ============ ADMIN METHODS ============

  // Get all users (admin only)
  async getAllUsers(limit = 50, offset = 0, search?: string): Promise<{
    users: Array<{
      id: number;
      erasureKey: string;
      deletedAt: Date | null;
      username: string;
      email: string;
      displayName: string | null;
      isAdmin: boolean;
      trialEndsAt: Date | null;
      isPro: boolean;
      subscriptionStatus: string;
      subscriptionPlan: string | null;
      subscriptionStartedAt: Date | null;
      lastLoginAt: Date | null;
      createdAt: Date;
      updatedAt: Date;
      funnelCount: number;
      leadCount: number;
    }>;
    total: number;
  }> {
    // Get total count
    const [countResult] = await db.select({ count: sql<number>`count(*)` })
      .from(users)
      .where(search ? sql`${users.username} ILIKE ${`%${search}%`} OR ${users.email} ILIKE ${`%${search}%`}` : undefined);

    // Get users with funnel and lead counts in a single query (no N+1)
    const searchCondition = search
      ? sql`${users.username} ILIKE ${`%${search}%`} OR ${users.email} ILIKE ${`%${search}%`}`
      : undefined;

    const usersWithCounts = await db.select({
      id: users.id,
      erasureKey: users.erasureKey,
      deletedAt: users.deletedAt,
      username: users.username,
      email: users.email,
      displayName: users.displayName,
      isAdmin: users.isAdmin,
      trialEndsAt: users.trialEndsAt,
      isPro: users.isPro,
      subscriptionStatus: users.subscriptionStatus,
      subscriptionPlan: users.subscriptionPlan,
      subscriptionStartedAt: users.subscriptionStartedAt,
      lastLoginAt: users.lastLoginAt,
      createdAt: users.createdAt,
      updatedAt: users.updatedAt,
      funnelCount: sql<number>`(SELECT count(*) FROM ${funnels} WHERE ${funnels.userId} = ${users.id})`,
      leadCount: sql<number>`(SELECT count(*) FROM ${leads} WHERE ${leads.userId} = ${users.id})`,
    })
      .from(users)
      .where(searchCondition)
      .orderBy(desc(users.createdAt))
      .limit(limit)
      .offset(offset);

    return {
      users: usersWithCounts.map(u => ({
        ...u,
        funnelCount: Number(u.funnelCount || 0),
        leadCount: Number(u.leadCount || 0),
      })),
      total: Number(countResult?.count || 0),
    };
  }

  // Update user (admin only)
  async updateUserAdmin(userId: number, updates: {
    isPro?: boolean;
    isAdmin?: boolean;
    subscriptionStatus?: string;
    subscriptionPlan?: string;
    trialEndsAt?: Date | null;
    subscriptionStartedAt?: Date | null;
  }): Promise<User | undefined> {
    const [user] = await db.update(users)
      .set({
        ...updates,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning();

    return user;
  }

  // Update user profile (self-service)
  async updateUserProfile(userId: number, updates: {
    displayName?: string;
    leadNotificationsEnabled?: boolean;
    hideBranding?: boolean;
  }): Promise<User | undefined> {
    const [user] = await db.update(users)
      .set({
        ...updates,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning();

    return user;
  }

  /**
   * E-Mail-Änderung: setzt die neue Adresse (normalisiert) und SETZT DIE
   * VERIFIKATION ZURÜCK — sonst ließe sich die Verifizierungspflicht durch
   * nachträgliches Ändern auf eine fremde Adresse umgehen.
   */
  async changeUserEmail(userId: number, email: string, verificationToken: string): Promise<User | undefined> {
    const [user] = await db.update(users)
      .set({
        email: email.toLowerCase(),
        emailVerifiedAt: null,
        emailVerificationToken: verificationToken,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning();
    return user;
  }

  /**
   * Alle Sessions eines Users invalidieren (Passwort-Reset/-Änderung) —
   * gestohlene Sessions überleben den Reset sonst.
   */
  async deleteUserSessions(userId: number): Promise<void> {
    await db.execute(
      sql`DELETE FROM "session" WHERE sess->'passport'->>'user' = ${String(userId)}`
    );
  }

  // Delete user (admin only)
  async deleteUserAdmin(userId: number): Promise<boolean | QueuedAccountErasure> {
    return requestAccountErasure(userId);
  }

  // Update last login timestamp
  async updateLastLogin(userId: number): Promise<void> {
    await db.update(users)
      .set({ lastLoginAt: new Date() })
      .where(eq(users.id, userId));
  }

  // Get admin statistics
  async getAdminStats(): Promise<{
    totalUsers: number;
    activeTrials: number;
    proUsers: number;
    cancelledUsers: number;
    expiredTrials: number;
    totalFunnels: number;
    totalLeads: number;
    newUsersToday: number;
    newUsersThisWeek: number;
    newUsersThisMonth: number;
    // Subscription plan breakdown
    plansBreakdown: { plan: string; count: number }[];
  }> {
    // Single query for scalar stats
    const [stats] = await db.select({
      totalUsers: sql<number>`(SELECT count(*) FROM ${users})`,
      activeTrials: sql<number>`(SELECT count(*) FROM ${users} WHERE ${users.subscriptionStatus} = 'trial' AND ${users.trialEndsAt} > NOW())`,
      proUsers: sql<number>`(SELECT count(*) FROM ${users} WHERE ${users.isPro} = true)`,
      cancelledUsers: sql<number>`(SELECT count(*) FROM ${users} WHERE ${users.subscriptionStatus} = 'cancelled')`,
      expiredTrials: sql<number>`(SELECT count(*) FROM ${users} WHERE ${users.subscriptionStatus} = 'trial' AND (${users.trialEndsAt} IS NULL OR ${users.trialEndsAt} <= NOW()))`,
      totalFunnels: sql<number>`(SELECT count(*) FROM ${funnels})`,
      totalLeads: sql<number>`(SELECT count(*) FROM ${leads})`,
      newUsersToday: sql<number>`(SELECT count(*) FROM ${users} WHERE ${users.createdAt} >= CURRENT_DATE)`,
      newUsersThisWeek: sql<number>`(SELECT count(*) FROM ${users} WHERE ${users.createdAt} >= NOW() - INTERVAL '7 days')`,
      newUsersThisMonth: sql<number>`(SELECT count(*) FROM ${users} WHERE ${users.createdAt} >= date_trunc('month', NOW()))`,
    }).from(sql`(SELECT 1) AS _dummy`);

    // Plan breakdown
    const planRows = await db.select({
      plan: sql<string>`COALESCE(${users.subscriptionPlan}, 'none')`,
      count: sql<number>`count(*)`,
    })
      .from(users)
      .where(sql`${users.isPro} = true`)
      .groupBy(sql`COALESCE(${users.subscriptionPlan}, 'none')`);

    return {
      totalUsers: Number(stats?.totalUsers || 0),
      activeTrials: Number(stats?.activeTrials || 0),
      proUsers: Number(stats?.proUsers || 0),
      cancelledUsers: Number(stats?.cancelledUsers || 0),
      expiredTrials: Number(stats?.expiredTrials || 0),
      totalFunnels: Number(stats?.totalFunnels || 0),
      totalLeads: Number(stats?.totalLeads || 0),
      newUsersToday: Number(stats?.newUsersToday || 0),
      newUsersThisWeek: Number(stats?.newUsersThisWeek || 0),
      newUsersThisMonth: Number(stats?.newUsersThisMonth || 0),
      plansBreakdown: planRows.map(r => ({ plan: String(r.plan), count: Number(r.count) })),
    };
  }

  // Create or ensure admin user exists
  async ensureAdminUser(username: string, password: string, email: string): Promise<User> {
    const existingAdmin = await this.getUserByUsername(username);
    if (existingAdmin) {
      // Update to admin if not already
      if (!existingAdmin.isAdmin) {
        await db.update(users)
          .set({ isAdmin: true })
          .where(eq(users.id, existingAdmin.id));
      }
      return existingAdmin;
    }

    // Create admin user
    const hashedPassword = await hashPassword(password);
    const [admin] = await db.insert(users).values({
      username,
      email,
      password: hashedPassword,
      isAdmin: true,
      isPro: true,
      subscriptionStatus: "active",
      subscriptionPlan: "enterprise",
    }).returning();

    return admin;
  }

  // ============ TEAMS ============

  async createTeam(name: string, ownerId: number): Promise<any> {
    const [team] = await db.insert(teams).values({ name, ownerId }).returning();
    // Add owner as team member
    await db.insert(teamMembers).values({
      teamId: team.id,
      userId: ownerId,
      role: "owner",
      acceptedAt: new Date(),
    });
    return team;
  }

  async getTeam(teamId: number, userId: number): Promise<any> {
    // User must be a member of the team
    const membership = await db.select()
      .from(teamMembers)
      .where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId)))
      .limit(1);
    if (membership.length === 0) return undefined;

    const [team] = await db.select().from(teams).where(eq(teams.id, teamId));
    return team;
  }

  async getTeamsByUser(userId: number): Promise<any[]> {
    const memberships = await db.select({
      team: teams,
      role: teamMembers.role,
    })
      .from(teamMembers)
      .innerJoin(teams, eq(teams.id, teamMembers.teamId))
      .where(eq(teamMembers.userId, userId));

    return memberships.map((m) => ({ ...m.team, role: m.role }));
  }

  async getTeamMembers(teamId: number): Promise<any[]> {
    const members = await db.select({
      id: teamMembers.id,
      teamId: teamMembers.teamId,
      userId: teamMembers.userId,
      role: teamMembers.role,
      invitedEmail: teamMembers.invitedEmail,
      acceptedAt: teamMembers.acceptedAt,
      createdAt: teamMembers.createdAt,
      username: users.username,
      email: users.email,
      displayName: users.displayName,
    })
      .from(teamMembers)
      .leftJoin(users, eq(users.id, teamMembers.userId))
      .where(eq(teamMembers.teamId, teamId));

    return members;
  }

  async addTeamMember(teamId: number, email: string, role: string = "member"): Promise<any> {
    const normalized = email.toLowerCase();
    const user = await this.getUserByEmail(normalized);

    // Duplikat-Check: dieselbe Person (per userId oder eingeladener E-Mail)
    // nicht zweimal ins selbe Team einladen.
    const existing = await db.select({ id: teamMembers.id }).from(teamMembers)
      .where(and(
        eq(teamMembers.teamId, teamId),
        user
          ? sql`(${teamMembers.userId} = ${user.id} OR lower(${teamMembers.invitedEmail}) = ${normalized})`
          : sql`lower(${teamMembers.invitedEmail}) = ${normalized}`,
      ));
    if (existing.length > 0) {
      throw new Error("DUPLICATE_MEMBER");
    }

    const [member] = await db.insert(teamMembers).values({
      teamId,
      // NULL = ausstehende Einladung; der Claim bei der Registrierung füllt nach.
      userId: user?.id ?? null,
      role,
      invitedEmail: normalized,
      acceptedAt: user ? new Date() : null,
    }).returning();

    return member;
  }

  async removeTeamMember(teamId: number, memberId: number): Promise<boolean> {
    const result = await db.delete(teamMembers)
      .where(and(eq(teamMembers.id, memberId), eq(teamMembers.teamId, teamId)));
    return (result as any).rowCount > 0;
  }

  async isTeamOwnerOrAdmin(teamId: number, userId: number): Promise<boolean> {
    const [membership] = await db.select()
      .from(teamMembers)
      .where(and(
        eq(teamMembers.teamId, teamId),
        eq(teamMembers.userId, userId),
      ))
      .limit(1);

    return membership?.role === "owner" || membership?.role === "admin";
  }

  async deleteTeam(teamId: number, ownerId: number): Promise<boolean> {
    const [team] = await db.select().from(teams).where(and(eq(teams.id, teamId), eq(teams.ownerId, ownerId)));
    if (!team) return false;
    await db.delete(teamMembers).where(eq(teamMembers.teamId, teamId));
    await db.delete(teams).where(eq(teams.id, teamId));
    return true;
  }

  // ============ API KEYS ============

  async createApiKey(userId: number, name: string, keyHash: string, keyPrefix: string): Promise<any> {
    const [key] = await db.insert(apiKeys).values({
      userId,
      name,
      keyHash,
      keyPrefix,
    }).returning();
    return key;
  }

  async getApiKeys(userId: number): Promise<any[]> {
    return db.select({
      id: apiKeys.id,
      userId: apiKeys.userId,
      name: apiKeys.name,
      keyPrefix: apiKeys.keyPrefix,
      lastUsedAt: apiKeys.lastUsedAt,
      createdAt: apiKeys.createdAt,
    })
      .from(apiKeys)
      .where(eq(apiKeys.userId, userId))
      .orderBy(desc(apiKeys.createdAt));
  }

  async getApiKeyByHash(keyHash: string): Promise<any> {
    const [key] = await db.select().from(apiKeys).where(eq(apiKeys.keyHash, keyHash));
    return key;
  }

  async deleteApiKey(keyId: number, userId: number): Promise<boolean> {
    const result = await db.delete(apiKeys)
      .where(and(eq(apiKeys.id, keyId), eq(apiKeys.userId, userId)));
    return (result as any).rowCount > 0;
  }

  async updateApiKeyLastUsed(keyId: number): Promise<void> {
    await db.update(apiKeys).set({ lastUsedAt: new Date() }).where(eq(apiKeys.id, keyId));
  }

  // ============ CUSTOM DOMAINS ============

  async listDomains(userId: number): Promise<Domain[]> {
    return await db
      .select()
      .from(domains)
      .where(eq(domains.userId, userId))
      .orderBy(desc(domains.createdAt)) as Domain[];
  }

  async getDomain(id: number, userId: number): Promise<Domain | undefined> {
    const [row] = await db
      .select()
      .from(domains)
      .where(and(eq(domains.id, id), eq(domains.userId, userId)));
    return row as Domain | undefined;
  }

  async getDomainByHostname(hostname: string): Promise<Domain | undefined> {
    const [row] = await db
      .select()
      .from(domains)
      .where(eq(domains.hostname, hostname.toLowerCase()));
    return row as Domain | undefined;
  }

  /** Verifizierte Custom-Domain eines Funnels (für Canonical auf /f/<slug>). */
  async getVerifiedDomainByFunnelId(funnelId: number): Promise<Domain | undefined> {
    const [row] = await db
      .select()
      .from(domains)
      .where(and(eq(domains.funnelId, funnelId), eq(domains.verified, true)))
      .limit(1);
    return row as Domain | undefined;
  }

  async createDomain(funnelId: number, userId: number, hostname: string): Promise<Domain> {
    const verificationToken = randomBytes(24).toString("hex");
    const [row] = await db
      .insert(domains)
      .values({
        funnelId,
        userId,
        hostname: hostname.toLowerCase(),
        verificationToken,
      })
      .returning();
    return row as Domain;
  }

  async markDomainVerified(id: number, userId: number): Promise<Domain | undefined> {
    const [row] = await db
      .update(domains)
      .set({ verified: true, verifiedAt: new Date(), sslStatus: "pending" })
      .where(and(eq(domains.id, id), eq(domains.userId, userId)))
      .returning();
    return row as Domain | undefined;
  }

  async deleteDomain(id: number, userId: number): Promise<boolean> {
    const result = await db
      .delete(domains)
      .where(and(eq(domains.id, id), eq(domains.userId, userId)));
    return (result as any).rowCount > 0;
  }

  // ============ FEHLERMELDUNGEN ============

  async createBugReport(report: InsertBugReport & {
    userId: number;
    screenshotPath?: string | null;
    attachmentPath?: string | null;
  }): Promise<BugReport> {
    const [row] = await db.insert(bugReports).values({
      userId: report.userId,
      description: report.description,
      pageUrl: report.pageUrl,
      userAgent: report.userAgent ?? null,
      viewport: report.viewport ?? null,
      clientErrors: report.clientErrors ?? null,
      screenshotPath: report.screenshotPath ?? null,
      attachmentPath: report.attachmentPath ?? null,
    }).returning();
    return row as BugReport;
  }

  /** Admin-Liste inkl. Melder-Adresse (Join) und Gesamtzahl für die Blätterung. */
  async getBugReports(status: BugReportStatus | "all", limit: number, offset: number): Promise<{ reports: BugReport[]; total: number }> {
    const where = status === "all" ? undefined : eq(bugReports.status, status);

    const rows = await db
      .select({
        id: bugReports.id,
        userId: bugReports.userId,
        description: bugReports.description,
        pageUrl: bugReports.pageUrl,
        userAgent: bugReports.userAgent,
        viewport: bugReports.viewport,
        clientErrors: bugReports.clientErrors,
        screenshotPath: bugReports.screenshotPath,
        attachmentPath: bugReports.attachmentPath,
        status: bugReports.status,
        emailSentAt: bugReports.emailSentAt,
        resolvedAt: bugReports.resolvedAt,
        createdAt: bugReports.createdAt,
        reporterEmail: users.email,
        reporterUsername: users.username,
      })
      .from(bugReports)
      .leftJoin(users, eq(bugReports.userId, users.id))
      .where(where)
      .orderBy(desc(bugReports.createdAt))
      .limit(limit)
      .offset(offset);

    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(bugReports)
      .where(where);

    return { reports: rows as unknown as BugReport[], total: countRow?.count ?? 0 };
  }

  async getBugReport(id: number): Promise<BugReport | undefined> {
    const [row] = await db.select().from(bugReports).where(eq(bugReports.id, id));
    return row as BugReport | undefined;
  }

  async setBugReportStatus(id: number, status: BugReportStatus): Promise<BugReport | undefined> {
    const [row] = await db.update(bugReports)
      .set({ status, resolvedAt: status === "done" ? new Date() : null })
      .where(eq(bugReports.id, id))
      .returning();
    return row as BugReport | undefined;
  }

  async setBugReportEmailSent(id: number): Promise<void> {
    await db.update(bugReports).set({ emailSentAt: new Date() }).where(eq(bugReports.id, id));
  }

  /** Löscht die Zeile und meldet die Dateinamen zurück, damit der Aufrufer die
   *  Bilder von der Platte räumen kann. */
  async deleteBugReport(id: number): Promise<{ screenshotPath: string | null; attachmentPath: string | null } | undefined> {
    const [row] = await db.delete(bugReports)
      .where(eq(bugReports.id, id))
      .returning({ screenshotPath: bugReports.screenshotPath, attachmentPath: bugReports.attachmentPath });
    return row;
  }

  async getBugReportsWithFilesBefore(cutoff: Date): Promise<{ id: number; screenshotPath: string | null; attachmentPath: string | null }[]> {
    return db.select({
      id: bugReports.id,
      screenshotPath: bugReports.screenshotPath,
      attachmentPath: bugReports.attachmentPath,
    })
      .from(bugReports)
      .where(and(
        lt(bugReports.createdAt, cutoff),
        sql`(${bugReports.screenshotPath} IS NOT NULL OR ${bugReports.attachmentPath} IS NOT NULL)`,
      ));
  }

  async clearBugReportFiles(ids: number[]): Promise<void> {
    if (ids.length === 0) return;
    await db.update(bugReports)
      .set({ screenshotPath: null, attachmentPath: null })
      .where(inArray(bugReports.id, ids));
  }

  async deleteBugReportsBefore(cutoff: Date): Promise<number> {
    const result = await db.delete(bugReports).where(and(lt(bugReports.createdAt, cutoff), isNull(bugReports.screenshotPath), isNull(bugReports.attachmentPath)));
    return (result as any).rowCount ?? 0;
  }
}

// Export singleton instance
export const storage = new DatabaseStorage();
