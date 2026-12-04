// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { and, eq, inArray, like } from "drizzle-orm";
import { analyticsEvents, emailLog, funnels, leads, users, workspaceFunnels, workspaceMembers, workspaces } from "@shared/schema";

// Never infer a connection from DATABASE_URL or a project .env file.
const connection = process.env.WORKSPACE_TEST_DATABASE_URL;
if (connection) {
  const url = new URL(connection);
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || !/^\/funnelsoftware_e2e(?:_[a-z0-9_]+)?$/.test(url.pathname) || url.search || url.hash || !["postgres:", "postgresql:"].includes(url.protocol)) {
    throw new Error("Workspace integration tests require a dedicated local *_e2e database");
  }
}

describe.skipIf(!connection)("workspace access and persistence", () => {
  let api: typeof import("./workspaces");
  let reports: typeof import("./workspace-reports");
  let database: typeof import("./db");
  const createdUsers: number[] = [];
  const previousConnection = process.env.DATABASE_URL;

  beforeAll(async () => {
    process.env.DATABASE_URL = connection;
    api = await import("./workspaces");
    reports = await import("./workspace-reports");
    database = await import("./db");
  });

  afterAll(async () => {
    if (database) {
      if (createdUsers.length) await database.db.delete(users).where(inArray(users.id, createdUsers));
      await database.pool.end();
    }
    if (previousConnection === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousConnection;
  });

  async function fixture() {
    const suffix = randomUUID();
    const rows = await database.db.insert(users).values([
      { username: `agency-${suffix}`, email: `agency-${suffix}@example.com`, password: "fixture", isPro: true, emailVerifiedAt: new Date() },
      { username: `client-${suffix}`, email: `client-${suffix}@example.com`, password: "fixture", isPro: false, trialEndsAt: null, emailVerifiedAt: new Date() },
      { username: `other-${suffix}`, email: `other-${suffix}@example.com`, password: "fixture", isPro: true, emailVerifiedAt: new Date() },
      { username: `pending-${suffix}`, email: `pending-${suffix}@example.com`, password: "fixture", emailVerifiedAt: null },
    ]).returning();
    createdUsers.push(...rows.map((row) => row.id));
    const [owner, client, other, unverified] = rows;
    const [funnel, unrelated, foreign] = await database.db.insert(funnels).values([
      { userId: owner.id, name: "Freigegeben", webhookSecret: "secret-webhook", metaCapiToken: "secret-capi" },
      { userId: owner.id, name: "Nicht freigegeben" },
      { userId: other.id, name: "Andere Agentur" },
    ]).returning();
    const [lead, hiddenLead] = await database.db.insert(leads).values([
      { userId: owner.id, funnelId: funnel.id, email: `visible-${suffix}@example.com` },
      { userId: owner.id, funnelId: unrelated.id, email: `hidden-${suffix}@example.com` },
    ]).returning();
    const workspace = await api.createWorkspace(owner.id, owner.email, "Kunde");
    await api.assignWorkspaceFunnels(workspace.id, owner.id, owner.email, [funnel.id]);
    const invite = await api.inviteWorkspaceMember(workspace.id, owner.id, owner.email, client.email);
    return { owner, client, other, unverified, funnel, unrelated, foreign, lead, hiddenLead, workspace, invite };
  }

  it("keeps existing users pending until verified explicit acceptance; a client's own Free plan is irrelevant", async () => {
    const f = await fixture();
    expect(f.invite.userId).toBeNull();
    expect(f.invite.acceptedAt).toBeNull();
    expect(await api.listWorkspaces(f.client.id, f.client.email)).toEqual([]);
    await expect(api.getWorkspaceLeads(f.workspace.id, f.client.id, f.client.email)).rejects.toMatchObject({ status: 404 });
    expect(await api.listWorkspaceInvitations(f.client.id, f.client.email)).toHaveLength(1);
    const accepted = await api.acceptWorkspaceInvitation(f.invite.id, f.client.id, f.client.email);
    expect(accepted).toMatchObject({ role: "client", ownerPlan: "pro", canChangeStatus: true, canManage: false });
    expect(await api.getWorkspaceLeads(f.workspace.id, f.client.id, f.client.email)).toHaveLength(1);
  });

  it("blocks unverified invitations and mismatched email identities", async () => {
    const f = await fixture();
    const invite = await api.inviteWorkspaceMember(f.workspace.id, f.owner.id, f.owner.email, f.unverified.email);
    await expect(api.acceptWorkspaceInvitation(invite.id, f.unverified.id, f.unverified.email)).rejects.toMatchObject({ code: "EMAIL_NOT_VERIFIED" });
    await expect(api.acceptWorkspaceInvitation(f.invite.id, f.other.id, f.other.email)).rejects.toMatchObject({ status: 404 });
    await expect(api.acceptWorkspaceInvitation(f.invite.id, f.other.id, f.client.email)).rejects.toMatchObject({ code: "EMAIL_NOT_VERIFIED" });
  });

  it("scopes lead details and safe funnel DTOs and denies client management", async () => {
    const f = await fixture();
    await api.acceptWorkspaceInvitation(f.invite.id, f.client.id, f.client.email);
    expect(await api.getWorkspaceFunnels(f.workspace.id, f.client.id, f.client.email)).toEqual([
      { id: f.funnel.id, name: f.funnel.name, status: "draft" },
    ]);
    await expect(api.getWorkspaceLeads(f.workspace.id, f.client.id, f.client.email, f.hiddenLead.id)).rejects.toMatchObject({ status: 404 });
    await expect(api.getWorkspaceLeads(f.workspace.id, f.other.id, f.other.email, f.lead.id)).rejects.toMatchObject({ status: 404 });
    await expect(api.listWorkspaceMembers(f.workspace.id, f.client.id, f.client.email)).rejects.toMatchObject({ status: 404 });
    await expect(api.assignWorkspaceFunnels(f.workspace.id, f.client.id, f.client.email, [])).rejects.toMatchObject({ status: 404 });
    await expect(api.deleteWorkspace(f.workspace.id, f.client.id, f.client.email)).rejects.toMatchObject({ status: 404 });
  });

  it("validates every assignment before replacing current resources and rejects cross-workspace sharing", async () => {
    const f = await fixture();
    await expect(api.assignWorkspaceFunnels(f.workspace.id, f.owner.id, f.owner.email, [f.funnel.id, f.foreign.id])).rejects.toMatchObject({ status: 404 });
    expect(await api.getWorkspaceFunnels(f.workspace.id, f.owner.id, f.owner.email)).toHaveLength(1);
    const second = await api.createWorkspace(f.owner.id, f.owner.email, "Zweiter Kunde");
    await expect(api.assignWorkspaceFunnels(second.id, f.owner.id, f.owner.email, [f.funnel.id])).rejects.toMatchObject({ status: 409 });
  });

  it("serializes competing assignments so a funnel never belongs to two customers", async () => {
    const f = await fixture();
    const second = await api.createWorkspace(f.owner.id, f.owner.email, "Zweiter Kunde");
    const outcomes = await Promise.allSettled([
      api.assignWorkspaceFunnels(f.workspace.id, f.owner.id, f.owner.email, [f.unrelated.id]),
      api.assignWorkspaceFunnels(second.id, f.owner.id, f.owner.email, [f.unrelated.id]),
    ]);
    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    const rejected = outcomes.find((outcome) => outcome.status === "rejected");
    expect(rejected?.status === "rejected" && rejected.reason).toMatchObject({ status: 409 });
    expect(await database.db.select().from(workspaceFunnels).where(eq(workspaceFunnels.funnelId, f.unrelated.id))).toHaveLength(1);
  });

  it("keeps revocation final when invitation acceptance races with it", async () => {
    const f = await fixture();
    const outcomes = await Promise.allSettled([
      api.acceptWorkspaceInvitation(f.invite.id, f.client.id, f.client.email),
      api.removeWorkspaceMember(f.workspace.id, f.invite.id, f.owner.id, f.owner.email),
    ]);
    expect(outcomes[1].status).toBe("fulfilled");
    await expect(api.getWorkspaceAccess(f.workspace.id, f.client.id, f.client.email)).rejects.toMatchObject({ status: 404 });
    expect(await database.db.select().from(workspaceMembers).where(eq(workspaceMembers.id, f.invite.id))).toHaveLength(0);
  });

  it("revokes access on the following request and excludes soft-deleted funnels", async () => {
    const f = await fixture();
    await api.acceptWorkspaceInvitation(f.invite.id, f.client.id, f.client.email);
    await database.db.update(funnels).set({ deletedAt: new Date() }).where(eq(funnels.id, f.funnel.id));
    expect(await api.getWorkspaceLeads(f.workspace.id, f.client.id, f.client.email)).toEqual([]);
    await expect(api.getWorkspaceFunnelAccess(f.workspace.id, f.funnel.id, f.client.id, f.client.email)).rejects.toMatchObject({ status: 404 });
    await database.db.update(funnels).set({ deletedAt: null }).where(eq(funnels.id, f.funnel.id));
    await api.removeWorkspaceMember(f.workspace.id, f.invite.id, f.owner.id, f.owner.email);
    await expect(api.getWorkspaceLeads(f.workspace.id, f.client.id, f.client.email)).rejects.toMatchObject({ status: 404 });
    await expect(api.acceptWorkspaceInvitation(f.invite.id, f.client.id, f.client.email)).rejects.toMatchObject({ status: 404 });
  });

  it("rechecks the verified identity after an account changes its email", async () => {
    const f = await fixture();
    await api.acceptWorkspaceInvitation(f.invite.id, f.client.id, f.client.email);
    await database.db.update(users).set({ emailVerifiedAt: null }).where(eq(users.id, f.client.id));
    await expect(api.getWorkspaceLeads(f.workspace.id, f.client.id, f.client.email)).rejects.toMatchObject({ code: "EMAIL_NOT_VERIFIED" });
  });

  it("pauses client reads on agency downgrade while keeping revocation available", async () => {
    const f = await fixture();
    await api.acceptWorkspaceInvitation(f.invite.id, f.client.id, f.client.email);
    await database.db.update(users).set({ isPro: false, trialEndsAt: null }).where(eq(users.id, f.owner.id));
    await expect(api.getWorkspaceLeads(f.workspace.id, f.client.id, f.client.email)).rejects.toMatchObject({ code: "WORKSPACE_PAUSED" });
    await expect(api.assignWorkspaceFunnels(f.workspace.id, f.owner.id, f.owner.email, [f.unrelated.id])).rejects.toMatchObject({ code: "PRO_REQUIRED" });
    await api.assignWorkspaceFunnels(f.workspace.id, f.owner.id, f.owner.email, []);
    await api.removeWorkspaceMember(f.workspace.id, f.invite.id, f.owner.id, f.owner.email);
    await api.deleteWorkspace(f.workspace.id, f.owner.id, f.owner.email);
  });

  it("preserves agency resources when a client account or workspace is deleted", async () => {
    const f = await fixture();
    await api.acceptWorkspaceInvitation(f.invite.id, f.client.id, f.client.email);
    await database.db.delete(users).where(eq(users.id, f.client.id));
    expect(await database.db.select().from(workspaceMembers).where(eq(workspaceMembers.id, f.invite.id))).toHaveLength(0);
    expect(await database.db.select().from(leads).where(eq(leads.id, f.lead.id))).toHaveLength(1);
    await api.deleteWorkspace(f.workspace.id, f.owner.id, f.owner.email);
    expect(await database.db.select().from(workspaceFunnels).where(eq(workspaceFunnels.workspaceId, f.workspace.id))).toHaveLength(0);
    expect(await database.db.select().from(funnels).where(eq(funnels.id, f.funnel.id))).toHaveLength(1);
    expect(await database.db.select().from(leads).where(eq(leads.id, f.lead.id))).toHaveLength(1);
  });

  it("cleans owned workspaces and shares when the agency account is deleted", async () => {
    const f = await fixture();
    await database.db.delete(users).where(eq(users.id, f.owner.id));
    expect(await database.db.select().from(workspaces).where(eq(workspaces.id, f.workspace.id))).toHaveLength(0);
    expect(await database.db.select().from(workspaceMembers).where(eq(workspaceMembers.id, f.invite.id))).toHaveLength(0);
    expect(await database.db.select().from(workspaceFunnels).where(eq(workspaceFunnels.workspaceId, f.workspace.id))).toHaveLength(0);
    expect(await database.db.select().from(users).where(eq(users.id, f.client.id))).toHaveLength(1);
  });
  it("stores whether a customer area shows inquiries or applications", async () => {
    const f = await fixture();
    expect(f.workspace.entryKind).toBe("inquiries");
    const renamed = await api.renameWorkspace(f.workspace.id, f.owner.id, f.owner.email, "Pflege Kunde", "applications");
    expect(renamed).toMatchObject({ name: "Pflege Kunde", entryKind: "applications" });
    const kept = await api.renameWorkspace(f.workspace.id, f.owner.id, f.owner.email, "Pflege Kunde 2");
    expect(kept.entryKind).toBe("applications");
    const recruiting = await api.createWorkspace(f.owner.id, f.owner.email, "Recruiting", "applications");
    expect(recruiting.entryKind).toBe("applications");
  });

  it("notifies accepted clients about new inquiries until they opt out or the agency is paused", async () => {
    const f = await fixture();
    expect(await api.newLeadRecipients(f.funnel.id, f.owner.id)).toEqual([]);
    await api.acceptWorkspaceInvitation(f.invite.id, f.client.id, f.client.email);
    expect(await api.newLeadRecipients(f.funnel.id, f.owner.id)).toEqual([{
      userId: f.client.id, email: f.client.email, workspaceId: f.workspace.id, workspaceName: "Kunde", entryKind: "inquiries",
    }]);
    expect(await api.newLeadRecipients(f.unrelated.id, f.owner.id)).toEqual([]);
    expect(await api.newLeadRecipients(f.funnel.id, f.other.id)).toEqual([]);
    expect(await api.getWorkspaceNotifications(f.workspace.id, f.client.id, f.client.email)).toEqual({ newLeads: true, weeklyReport: true });
    expect(await api.updateWorkspaceNotifications(f.workspace.id, f.client.id, f.client.email, { newLeads: false }))
      .toEqual({ newLeads: false, weeklyReport: true });
    expect(await api.newLeadRecipients(f.funnel.id, f.owner.id)).toEqual([]);
    await api.updateWorkspaceNotifications(f.workspace.id, f.client.id, f.client.email, { newLeads: true });
    await expect(api.updateWorkspaceNotifications(f.workspace.id, f.owner.id, f.owner.email, { newLeads: false })).rejects.toMatchObject({ status: 400 });
    expect(await api.updateWorkspaceNotifications(f.workspace.id, f.owner.id, f.owner.email, { weeklyReport: false }))
      .toEqual({ newLeads: null, weeklyReport: false });
    await expect(api.updateWorkspaceNotifications(f.workspace.id, f.other.id, f.other.email, { weeklyReport: false })).rejects.toMatchObject({ status: 404 });
    await database.db.update(users).set({ isPro: false, trialEndsAt: null }).where(eq(users.id, f.owner.id));
    expect(await api.newLeadRecipients(f.funnel.id, f.owner.id)).toEqual([]);
    // Abbestellen bleibt auch im pausierten Bereich möglich.
    expect(await api.updateWorkspaceNotifications(f.workspace.id, f.client.id, f.client.email, { weeklyReport: false }))
      .toEqual({ newLeads: true, weeklyReport: false });
  });

  it("builds the weekly report from the last calendar week and sends it once per recipient", async () => {
    const f = await fixture();
    await api.acceptWorkspaceInvitation(f.invite.id, f.client.id, f.client.email);
    await database.db.delete(leads).where(eq(leads.funnelId, f.funnel.id));
    await database.db.insert(leads).values([
      { userId: f.owner.id, funnelId: f.funnel.id, createdAt: new Date("2026-11-24T10:00:00Z"), status: "new" },
      { userId: f.owner.id, funnelId: f.funnel.id, createdAt: new Date("2026-11-27T10:00:00Z"), status: "contacted", stageId: "contacted" },
      { userId: f.owner.id, funnelId: f.funnel.id, createdAt: new Date("2026-11-18T10:00:00Z"), status: "new" },
      { userId: f.owner.id, funnelId: f.funnel.id, createdAt: new Date("2026-12-01T20:00:00Z"), status: "new" },
    ]);
    await database.db.insert(analyticsEvents).values([
      { funnelId: f.funnel.id, eventType: "view", timestamp: new Date("2026-11-24T09:00:00Z") },
      { funnelId: f.funnel.id, eventType: "view", timestamp: new Date("2026-11-25T09:00:00Z") },
      { funnelId: f.funnel.id, eventType: "pageView", timestamp: new Date("2026-11-25T09:00:00Z") },
      { funnelId: f.funnel.id, eventType: "view", timestamp: new Date("2026-11-30T09:00:00Z") },
    ]);
    const now = new Date("2026-12-02T08:00:00Z");
    const report = await reports.buildWorkspaceWeeklyReport(f.workspace.id, reports.lastCompletedWeek(now), now);
    expect(report).toMatchObject({
      workspaceName: "Kunde", entryKind: "inquiries", total: 2, previousTotal: 1, visits: 2, open: 3, stale: 2,
      funnels: [{ id: f.funnel.id, name: "Freigegeben", leads: 2, visits: 2 }],
    });
    await api.updateWorkspaceNotifications(f.workspace.id, f.client.id, f.client.email, { weeklyReport: false });
    await reports.runWorkspaceWeeklyReportJob(now);
    await api.updateWorkspaceNotifications(f.workspace.id, f.client.id, f.client.email, { weeklyReport: true });
    await reports.runWorkspaceWeeklyReportJob(now);
    await reports.runWorkspaceWeeklyReportJob(new Date("2026-12-03T08:00:00Z"));
    const logged = await database.db.select({ userId: emailLog.userId, periodKey: emailLog.periodKey }).from(emailLog)
      .where(and(inArray(emailLog.userId, [f.owner.id, f.client.id]), like(emailLog.emailType, "workspace_weekly_report:%")));
    expect(logged.sort((a, b) => a.userId - b.userId)).toEqual([
      { userId: f.owner.id, periodKey: "2026-W48" }, { userId: f.client.id, periodKey: "2026-W48" },
    ].sort((a, b) => a.userId - b.userId));
    // Montag vor 7 Uhr: noch kein Bericht für die neue Woche.
    await reports.runWorkspaceWeeklyReportJob(new Date("2026-12-07T05:00:00Z"));
    expect(await database.db.select().from(emailLog).where(and(eq(emailLog.userId, f.owner.id), eq(emailLog.periodKey, "2026-W49")))).toHaveLength(0);
  });
});
