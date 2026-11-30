// @vitest-environment node
import { describe, expect, it } from "vitest";
import { withoutLinks } from "./email";

describe("withoutLinks (frei gewählte Namen in Mails)", () => {
  it("entfernt URLs und Domains", () => {
    expect(withoutLinks("Zahlung fällig: https://evil.example/pay")).toBe("Zahlung fällig: [Link entfernt]");
    expect(withoutLinks("Infos auf www.example.net")).toBe("Infos auf [Link entfernt]");
    expect(withoutLinks("Login bei konto-sperre.de/login")).toBe("Login bei [Link entfernt]");
  });

  it("lässt normale Namen unverändert und kürzt sehr lange", () => {
    expect(withoutLinks("Bewerber-Funnel Müller GmbH")).toBe("Bewerber-Funnel Müller GmbH");
    expect(withoutLinks("SUPERBRAND.marketing")).toBe("SUPERBRAND.marketing");
    expect(withoutLinks("x".repeat(200))).toHaveLength(120);
  });
});
