import { describe, expect, it } from "vitest";
import {
  collectUploadFilenames, createFunnelHandoverSchema, handoverStatus, rewriteUploadRefs, themeForRecipient, uploadFilename,
} from "./funnel-handover";

const pages = [
  {
    id: "p1",
    backgroundImage: "/uploads/hintergrund.webp",
    elements: [
      { id: "e1", type: "image", imageUrl: "/uploads/logo.webp" },
      { id: "e2", type: "image", imageUrl: "/templates/recruiting/hero.webp" },
      { id: "e3", type: "audio", audioUrl: "/uploads/ansage.mp3" },
      { id: "e4", type: "text", content: "Siehe /uploads/logo.webp im Text" },
      { id: "e5", type: "slider", slides: [{ image: "/uploads/slide.webp" }, { image: "https://example.test/uploads/fremd.webp" }] },
    ],
  },
];

describe("Funnel-Übergabe: Datei-Verweise", () => {
  it("erkennt nur exakte Verweise auf hochgeladene Dateien", () => {
    expect(uploadFilename("/uploads/logo.webp")).toBe("logo.webp");
    expect(uploadFilename("/uploads/../etc/passwd")).toBeNull();
    expect(uploadFilename("/uploads/a/b.webp")).toBeNull();
    expect(uploadFilename("https://example.test/uploads/x.webp")).toBeNull();
    expect(uploadFilename("/templates/x.webp")).toBeNull();
    expect(uploadFilename("Text mit /uploads/x.webp")).toBeNull();
  });

  it("sammelt alle verschachtelten Verweise ohne Vorlagenbilder, Fremd-URLs und Fließtext", () => {
    expect([...collectUploadFilenames(pages)].sort()).toEqual(["ansage.mp3", "hintergrund.webp", "logo.webp", "slide.webp"]);
  });

  it("schreibt nur die kopierten Dateien um und lässt alles andere unverändert", () => {
    const renamed = new Map([["logo.webp", "neu-logo.webp"], ["slide.webp", "neu-slide.webp"]]);
    const result = rewriteUploadRefs(pages, renamed);
    expect(result[0].elements[0].imageUrl).toBe("/uploads/neu-logo.webp");
    expect(result[0].elements[4].slides?.[0].image).toBe("/uploads/neu-slide.webp");
    expect(result[0].backgroundImage).toBe("/uploads/hintergrund.webp");
    expect(result[0].elements[1].imageUrl).toBe("/templates/recruiting/hero.webp");
    expect(result[0].elements[3].content).toBe("Siehe /uploads/logo.webp im Text");
    // Das Original bleibt unangetastet.
    expect(pages[0].elements[0].imageUrl).toBe("/uploads/logo.webp");
  });

  it("entfernt den Bezug auf den Markenstil des Absenders", () => {
    const theme = { primaryColor: "#123456", source: { id: 7, version: 2 } };
    expect(themeForRecipient(theme)).toEqual({ primaryColor: "#123456" });
  });
});

describe("Funnel-Übergabe: Eingaben und Status", () => {
  it("normalisiert die Empfängeradresse und lehnt Zusatzfelder ab", () => {
    expect(createFunnelHandoverSchema.parse({ email: "  Kunde@Firma.DE " })).toEqual({ email: "kunde@firma.de" });
    expect(createFunnelHandoverSchema.safeParse({ email: "keine-adresse" }).success).toBe(false);
    expect(createFunnelHandoverSchema.safeParse({ email: "a@b.de", funnelId: 1 }).success).toBe(false);
  });

  it("zeigt abgelaufene offene Übergaben als abgelaufen und laufende Annahmen als offen", () => {
    const past = new Date(Date.now() - 1000);
    const future = new Date(Date.now() + 60_000);
    expect(handoverStatus({ status: "pending", expiresAt: past })).toBe("expired");
    expect(handoverStatus({ status: "pending", expiresAt: future })).toBe("pending");
    expect(handoverStatus({ status: "accepting", expiresAt: future })).toBe("pending");
    expect(handoverStatus({ status: "accepted", expiresAt: past })).toBe("accepted");
  });
});
