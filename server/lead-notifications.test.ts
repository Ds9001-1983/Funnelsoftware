import { describe, expect, it, vi } from "vitest";
vi.mock("./workspaces", () => ({ newLeadRecipients: vi.fn() }));
vi.mock("./email", () => ({ sendLeadNotificationEmail: vi.fn().mockResolvedValue(true) }));
import { leadAnswerRows, notifyNewLead } from "./lead-notifications";
import { newLeadRecipients } from "./workspaces";
import { sendLeadNotificationEmail } from "./email";

const snapshot = (fields: { label: string; value: string; optionText?: string }[]) => ({
  version: 1 as const, documentVersion: 3 as const, contentRevisionId: 1, path: ["p1"],
  fields: fields.map((field, index) => ({ pageId: "p1", elementId: `e${index}`, ...field })),
});

describe("leadAnswerRows", () => {
  it("nutzt Beschriftung und Antworttext aus dem Snapshot und lässt Kontaktdaten weg", () => {
    const rows = leadAnswerRows({
      name: "Ada", email: "ada@example.com",
      answerSnapshot: snapshot([
        { label: "Welche Leistung?", value: "opt-1", optionText: "Kaminofen" },
        { label: "PLZ", value: "42103" },
        { label: "E-Mail", value: "ada@example.com" },
        { label: "Leer", value: "   " },
      ]),
      answers: { ignoriert: "weil Snapshot vorhanden" },
    });
    expect(rows).toEqual([{ label: "Welche Leistung?", value: "Kaminofen" }, { label: "PLZ", value: "42103" }]);
  });

  it("fällt auf freie Antworten zurück und kürzt lange Werte", () => {
    const rows = leadAnswerRows({ answers: { Zeitraum: "sofort", Liste: ["a", "b"], Nachricht: "x".repeat(2000), Objekt: { a: 1 } } });
    expect(rows[0]).toEqual({ label: "Zeitraum", value: "sofort" });
    expect(rows[1]).toEqual({ label: "Liste", value: "a, b" });
    expect(rows[2].value).toHaveLength(1000);
    expect(rows).toHaveLength(3);
  });
});

describe("notifyNewLead", () => {
  const funnel = { id: 7, name: "Kaminofen Januar", userId: 1 };

  it("schickt nichts, wenn der Lead im Free-Plan gesperrt ist", async () => {
    vi.mocked(sendLeadNotificationEmail).mockClear();
    await notifyNewLead({ funnel, lead: { name: "Ada" }, owner: { email: "owner@example.com" }, locked: true });
    expect(sendLeadNotificationEmail).not.toHaveBeenCalled();
    expect(newLeadRecipients).not.toHaveBeenCalled();
  });

  it("benachrichtigt Betreiber und Kundenzugänge mit Link in den Kundenbereich", async () => {
    vi.mocked(sendLeadNotificationEmail).mockClear();
    vi.mocked(newLeadRecipients).mockResolvedValue([
      { userId: 2, email: "kunde@example.com", workspaceId: 3, workspaceName: "Ofenwelt", entryKind: "inquiries" },
      { userId: 1, email: "OWNER@example.com", workspaceId: 3, workspaceName: "Ofenwelt", entryKind: "inquiries" },
    ]);
    await notifyNewLead({ funnel, lead: { name: "Ada", answers: { PLZ: "42103" } }, owner: { email: "owner@example.com", leadNotificationsEnabled: true }, locked: false });
    expect(sendLeadNotificationEmail).toHaveBeenCalledTimes(2);
    expect(vi.mocked(sendLeadNotificationEmail).mock.calls[0][0]).toBe("owner@example.com");
    expect(vi.mocked(sendLeadNotificationEmail).mock.calls[1]).toEqual(["kunde@example.com", expect.anything(), "Kaminofen Januar", expect.objectContaining({
      noun: "Anfrage", workspaceName: "Ofenwelt", linkPath: "/workspaces/3", answers: [{ label: "PLZ", value: "42103" }],
    })]);
  });

  it("respektiert die abbestellte Betreiber-Mail, benachrichtigt aber den Kunden", async () => {
    vi.mocked(sendLeadNotificationEmail).mockClear();
    vi.mocked(newLeadRecipients).mockResolvedValue([{ userId: 2, email: "kunde@example.com", workspaceId: 3, workspaceName: "Pflege", entryKind: "applications" }]);
    await notifyNewLead({ funnel, lead: {}, owner: { email: "owner@example.com", leadNotificationsEnabled: false }, locked: false });
    expect(sendLeadNotificationEmail).toHaveBeenCalledTimes(1);
    expect(vi.mocked(sendLeadNotificationEmail).mock.calls[0][3]).toEqual(expect.objectContaining({ noun: "Bewerbung" }));
  });
});
