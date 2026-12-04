import { describe, expect, it } from "vitest";
import { isInServiceArea, normalizePostalCode, parseServiceArea } from "./service-area";

describe("Einzugsgebiet", () => {
  it("versteht Präfixe, Bereiche und einzelne PLZ und meldet den Rest", () => {
    const parsed = parseServiceArea("42, 40210-40629;\n51373\nKöln, 50000-49999, 4000-40000");
    expect(parsed.rules).toEqual([
      { kind: "prefix", value: "42" },
      { kind: "range", from: 40210, to: 40629, length: 5 },
      { kind: "prefix", value: "51373" },
    ]);
    expect(parsed.invalid).toEqual(["Köln", "50000-49999", "4000-40000"]);
  });

  it("prüft PLZ gegen das Gebiet", () => {
    const area = "42, 40210-40629, 51373";
    expect(isInServiceArea("42103", area)).toBe(true);
    expect(isInServiceArea("40477", area)).toBe(true);
    expect(isInServiceArea("40630", area)).toBe(false);
    expect(isInServiceArea("51373", area)).toBe(true);
    expect(isInServiceArea("51379", area)).toBe(false);
    expect(isInServiceArea("D-42 103", area)).toBe(true);
    expect(isInServiceArea("4210", area)).toBe(false);
    expect(isInServiceArea("abc", area)).toBe(false);
  });

  it("schränkt ohne Regeln nicht ein und unterstützt vierstellige PLZ", () => {
    expect(isInServiceArea("12345", "")).toBe(true);
    expect(isInServiceArea("12345", undefined)).toBe(true);
    expect(isInServiceArea("8001", "8000-8099")).toBe(true);
    expect(isInServiceArea("80010", "8000-8099")).toBe(false);
    expect(normalizePostalCode(" CH-8001 ")).toBe("8001");
  });
});
