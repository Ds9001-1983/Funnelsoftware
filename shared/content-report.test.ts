import { describe, expect, it } from "vitest";
import { createContentReportSchema, decideContentReportSchema, parseReportedUrl } from "./content-report";

const valid = {
  url: "https://trichterwerk.de/f/beispiel",
  category: "betrug",
  explanation: "Die Seite sammelt Kontodaten unter dem Namen einer echten Bank ein.",
  name: "Erika Muster",
  email: "Erika@Example.TEST",
  goodFaith: true,
};

describe("Meldung rechtswidriger Inhalte: Eingaben", () => {
  it("akzeptiert eine vollständige Meldung und normalisiert die E-Mail", () => {
    expect(createContentReportSchema.parse(valid)).toMatchObject({ email: "erika@example.test", category: "betrug" });
  });

  it("verlangt Name und E-Mail außer bei Kindesmissbrauch (Art. 16 Abs. 2 lit. c DSA)", () => {
    const anonymous = { ...valid, name: "", email: "" };
    const result = createContentReportSchema.safeParse(anonymous);
    expect(result.success).toBe(false);
    expect(result.error?.errors.map((e) => e.path[0])).toEqual(expect.arrayContaining(["name", "email"]));
    expect(createContentReportSchema.safeParse({ ...anonymous, category: "kindesmissbrauch" }).success).toBe(true);
  });

  it("verlangt Begründung, gültige Adresse und die Erklärung in gutem Glauben", () => {
    expect(createContentReportSchema.safeParse({ ...valid, explanation: "zu kurz" }).success).toBe(false);
    expect(createContentReportSchema.safeParse({ ...valid, url: "javascript:alert(1)" }).success).toBe(false);
    expect(createContentReportSchema.safeParse({ ...valid, url: "keine adresse" }).success).toBe(false);
    expect(createContentReportSchema.safeParse({ ...valid, goodFaith: false }).success).toBe(false);
    expect(createContentReportSchema.safeParse({ ...valid, category: "unbekannt" }).success).toBe(false);
    expect(createContentReportSchema.safeParse({ ...valid, email: "kein-at" }).success).toBe(false);
  });

  it("weist ausgefüllte Honigtopf-Felder und Zusatzfelder ab", () => {
    expect(createContentReportSchema.safeParse({ ...valid, website: "spam" }).success).toBe(false);
    expect(createContentReportSchema.safeParse({ ...valid, funnelId: 1 }).success).toBe(false);
  });
});

describe("Meldung: Entscheidung", () => {
  it("verlangt bei Sperrung und Ablehnung eine Begründung", () => {
    expect(decideContentReportSchema.safeParse({ status: "removed" }).success).toBe(false);
    expect(decideContentReportSchema.safeParse({ status: "rejected", decisionNote: "kurz" }).success).toBe(false);
    expect(decideContentReportSchema.safeParse({ status: "in_review" }).success).toBe(true);
    expect(decideContentReportSchema.parse({ status: "removed", decisionNote: "Phishing-Seite einer Bank, eindeutig rechtswidrig." }))
      .toEqual({ status: "removed", decisionNote: "Phishing-Seite einer Bank, eindeutig rechtswidrig.", notifyReporter: true });
  });

  it("kennt keine abwählbare Kundenbenachrichtigung und kein optionales Offline-Nehmen mehr", () => {
    expect(decideContentReportSchema.safeParse({ status: "removed", decisionNote: "Phishing-Seite einer Bank, eindeutig.", notifyOwner: false }).success).toBe(false);
    expect(decideContentReportSchema.safeParse({ status: "removed", decisionNote: "Phishing-Seite einer Bank, eindeutig.", unpublishFunnel: false }).success).toBe(false);
  });
});

describe("parseReportedUrl", () => {
  it("erkennt Plattform-Funnels über /f/<kennung>", () => {
    expect(parseReportedUrl("https://trichterwerk.de/f/mein-funnel")).toEqual({ kind: "platform", identifier: "mein-funnel" });
    expect(parseReportedUrl("https://www.trichterwerk.de/f/3f2a?utm=1#x")).toEqual({ kind: "platform", identifier: "3f2a" });
  });

  it("liefert für andere Plattformseiten nichts und für fremde Hosts die Kundendomain", () => {
    expect(parseReportedUrl("https://trichterwerk.de/preise")).toBeNull();
    expect(parseReportedUrl("https://Funnel.Kunde.DE./angebot")).toEqual({ kind: "domain", hostname: "funnel.kunde.de" });
    expect(parseReportedUrl("kaputt")).toBeNull();
  });
});
