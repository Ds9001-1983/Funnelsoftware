import { z } from "zod";
import type { Lead, PlanId } from "./schema";

export const workspaceIdSchema = z.number().int().positive();
export const workspaceNameSchema = z.string().trim().min(1, "Name ist erforderlich").max(100);
/** Kundenbereiche zeigen Anfragen (Handwerk, Dienstleister) oder Bewerbungen (Recruiting). */
export const WORKSPACE_ENTRY_KINDS = ["inquiries", "applications"] as const;
export const workspaceEntryKindSchema = z.enum(WORKSPACE_ENTRY_KINDS);
export type WorkspaceEntryKind = z.infer<typeof workspaceEntryKindSchema>;
export const createWorkspaceSchema = z.object({
  name: workspaceNameSchema,
  entryKind: workspaceEntryKindSchema.default("inquiries"),
}).strict();
export const updateWorkspaceSchema = z.object({
  name: workspaceNameSchema,
  entryKind: workspaceEntryKindSchema.optional(),
}).strict();
/** Eigene Benachrichtigungen im Kundenbereich; neue Anfragen steuert der Betreiber in seinen Einstellungen. */
export const updateWorkspaceNotificationsSchema = z.object({
  newLeads: z.boolean().optional(),
  weeklyReport: z.boolean().optional(),
}).strict().refine((value) => value.newLeads !== undefined || value.weeklyReport !== undefined, "Keine Änderung angegeben");

export interface EntryWording {
  singular: string;
  plural: string;
  /** Akkusativ mit Artikel, z. B. „die Anfrage“. */
  theSingular: string;
  untitled: string;
  locked: string;
}

export const ENTRY_WORDING: Record<WorkspaceEntryKind, EntryWording> = {
  inquiries: { singular: "Anfrage", plural: "Anfragen", theSingular: "die Anfrage", untitled: "Anfrage ohne Namen", locked: "Geschützte Anfrage" },
  applications: { singular: "Bewerbung", plural: "Bewerbungen", theSingular: "die Bewerbung", untitled: "Bewerbung ohne Namen", locked: "Geschützte Bewerbung" },
};
export const assignWorkspaceFunnelsSchema = z.object({
  funnelIds: z.array(workspaceIdSchema).max(1000).refine(
    (ids) => new Set(ids).size === ids.length,
    "Ein Funnel darf nur einmal zugeordnet werden",
  ),
}).strict();
export const inviteWorkspaceMemberSchema = z.object({
  email: z.string().trim().email("Gültige E-Mail-Adresse erforderlich").max(254).transform((email) => email.toLowerCase()),
}).strict();
export const acceptWorkspaceInvitationSchema = z.object({}).strict();

export type WorkspaceRole = "owner" | "client";

export interface WorkspaceSummary {
  id: number;
  name: string;
  ownerId: number;
  role: WorkspaceRole;
  ownerPlan: PlanId;
  paused: boolean;
  canManage: boolean;
  canChangeStatus: boolean;
  entryKind: WorkspaceEntryKind;
  createdAt: string;
  updatedAt: string;
  /** Nur in der Einzelansicht: Einstellungen der angemeldeten Person. newLeads null = Konto-Einstellung des Betreibers. */
  notifications?: WorkspaceNotifications;
}

export interface WorkspaceNotifications {
  newLeads: boolean | null;
  weeklyReport: boolean;
}

/** Deliberate allowlist: no editor data, tracking tokens or integration secrets. */
export interface WorkspaceFunnel {
  id: number;
  name: string;
  status: "draft" | "published" | "archived";
}

export interface WorkspaceMember {
  id: number;
  workspaceId: number;
  userId: number | null;
  invitedEmail: string;
  role: "client";
  acceptedAt: string | null;
  createdAt: string;
  displayName: string | null;
}

export interface WorkspaceInvitation {
  id: number;
  workspaceId: number;
  workspaceName: string;
  invitedEmail: string;
  createdAt: string;
}

export interface WorkspaceInviteResponse {
  member: WorkspaceMember;
  emailSent: boolean;
}

export type WorkspaceLead = Lead;
