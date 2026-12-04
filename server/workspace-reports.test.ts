import { describe, expect, it, vi } from "vitest";
vi.mock("./db", () => ({ db: {} }));
vi.mock("./storage", () => ({ storage: {} }));
import { isoWeekKey, lastCompletedWeek } from "./workspace-reports";

describe("Wochenbericht: Zeitraum", () => {
  it("berichtet die abgeschlossene Woche Montag bis Sonntag in deutscher Zeit", () => {
    // Mittwoch, 3.12.2026, 10 Uhr Berlin (Winterzeit, UTC+1)
    const week = lastCompletedWeek(new Date("2026-12-03T09:00:00Z"));
    // Montag 23.11. 0 Uhr bis Montag 30.11. 0 Uhr Berlin
    expect(week.start.toISOString()).toBe("2026-11-22T23:00:00.000Z");
    expect(week.end.toISOString()).toBe("2026-11-29T23:00:00.000Z");
    expect(week.previousStart.toISOString()).toBe("2026-11-15T23:00:00.000Z");
    expect(week.key).toBe("2026-W48");
    expect(week.due).toBe(true);
  });

  it("sendet montags erst ab 7 Uhr deutscher Zeit", () => {
    expect(lastCompletedWeek(new Date("2026-11-30T05:59:00Z")).due).toBe(false);
    expect(lastCompletedWeek(new Date("2026-11-30T06:00:00Z")).due).toBe(true);
    expect(lastCompletedWeek(new Date("2026-11-30T06:00:00Z")).key).toBe("2026-W48");
  });

  it("behandelt die Woche der Zeitumstellung mit 167 Stunden", () => {
    // Umstellung auf Sommerzeit am 29.3.2026; Bericht am Montag, 30.3.
    const week = lastCompletedWeek(new Date("2026-03-30T08:00:00Z"));
    expect(week.start.toISOString()).toBe("2026-03-22T23:00:00.000Z");
    expect(week.end.toISOString()).toBe("2026-03-29T22:00:00.000Z");
    expect(week.key).toBe("2026-W13");
  });

  it("vergibt ISO-Kalenderwochen auch über den Jahreswechsel", () => {
    expect(isoWeekKey(2026, 12, 28)).toBe("2026-W53");
    expect(isoWeekKey(2027, 1, 3)).toBe("2026-W53");
    expect(isoWeekKey(2027, 1, 4)).toBe("2027-W01");
    // Sonntagabend kurz vor Mitternacht gehört noch zur alten Woche.
    expect(lastCompletedWeek(new Date("2027-01-04T07:00:00Z")).key).toBe("2026-W53");
  });
});
