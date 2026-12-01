import { describe, expect, it } from "vitest";
import { csvField, csvRow, EXPORT_README, safeName } from "./account-export";

describe("Kontoexport: CSV", () => {
  it("quotet Trennzeichen, Anführungszeichen und Zeilenumbrüche", () => {
    expect(csvField("einfach")).toBe("einfach");
    expect(csvField("a;b")).toBe('"a;b"');
    expect(csvField('sagt "hallo"')).toBe('"sagt ""hallo"""');
    expect(csvField("zeile 1\nzeile 2")).toBe('"zeile 1\nzeile 2"');
    expect(csvField(null)).toBe("");
    expect(csvField({ frage: "Antwort" })).toBe('"{""frage"":""Antwort""}"');
  });

  it("entschärft Formeln gegen CSV-Injection", () => {
    expect(csvField("=HYPERLINK(\"http://x\")")).toBe("\"'=HYPERLINK(\"\"http://x\"\")\"");
    expect(csvField("+49 170 123")).toBe("'+49 170 123");
    expect(csvField("-1")).toBe("'-1");
    expect(csvField("@cmd")).toBe("'@cmd");
  });

  it("verbindet Felder mit Semikolon", () => {
    expect(csvRow([1, "Max", "max@example.test"])).toBe("1;Max;max@example.test");
  });
});

describe("Kontoexport: Dateinamen und Beschreibung", () => {
  it("macht sichere ASCII-Namen ohne Pfadtrenner", () => {
    expect(safeName("Bewerber-Funnel Müller & Söhne")).toBe("Bewerber-Funnel-Muller-Sohne");
    expect(safeName("Straße")).toBe("Strasse");
    expect(safeName("../../etc/passwd")).toBe("etc-passwd");
    expect(safeName("…", "funnel")).toBe("funnel");
    expect(safeName("x".repeat(100))).toHaveLength(60);
  });

  it("nennt, was nicht enthalten ist", () => {
    expect(EXPORT_README).toContain("Nicht enthalten");
    expect(EXPORT_README).toContain("Webhook-Geheimnisse");
  });
});
