import { describe, it, expect } from "vitest";
import { changelog, formatChangelogDate, latestChangelogEntry } from "./changelog";

describe("changelog", () => {
  it("hat gültige Datumsangaben im Format JJJJ-MM-TT", () => {
    for (const entry of changelog) {
      expect(entry.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      const parsed = new Date(`${entry.date}T00:00:00Z`);
      expect(Number.isNaN(parsed.getTime())).toBe(false);
      // Rundreise schließt Daten wie 2026-02-31 aus.
      expect(parsed.toISOString().slice(0, 10)).toBe(entry.date);
    }
  });

  it("ist absteigend sortiert, damit die Startseite den neuesten Eintrag zeigt", () => {
    const dates = changelog.map((e) => e.date);
    expect([...dates].sort().reverse()).toEqual(dates);
    expect(latestChangelogEntry).toBe(changelog[0]);
  });

  it("kündigt nichts mit einem Datum in der Zukunft an", () => {
    // Einen Tag Puffer für Zeitzonen (Datum = Berliner Veröffentlichungstag).
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    for (const entry of changelog) expect(entry.date <= tomorrow).toBe(true);
  });

  it("hat kurze Titel, die in die Startseiten-Zeile passen, und echten Text", () => {
    for (const entry of changelog) {
      expect(entry.title.trim().length).toBeGreaterThan(0);
      expect(entry.title.length).toBeLessThanOrEqual(64);
      expect(entry.text.trim().length).toBeGreaterThan(20);
    }
  });

  it("formatiert Datumsangaben deutsch und unabhängig von der Gerätezeitzone", () => {
    expect(formatChangelogDate("2026-11-30")).toBe("30. November 2026");
    expect(formatChangelogDate("2026-01-01")).toBe("1. Januar 2026");
  });
});
