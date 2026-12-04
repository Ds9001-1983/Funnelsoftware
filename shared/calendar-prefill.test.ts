import { describe, expect, it } from "vitest";
import { calendarPrefillNotice, withCalendarPrefill } from "./calendar-prefill";

describe("Terminbuchung vorausfüllen", () => {
  it("setzt Name, E-Mail und UTM-Parameter für Calendly und Cal.com", () => {
    const url = new URL(withCalendarPrefill("https://calendly.com/ofenwelt/beratung", { name: "  Ada   Lovelace ", email: "ada@example.com" }, "?utm_source=meta&utm_campaign=winter&fbclid=x"));
    expect(url.searchParams.get("name")).toBe("Ada Lovelace");
    expect(url.searchParams.get("email")).toBe("ada@example.com");
    expect(url.searchParams.get("utm_source")).toBe("meta");
    expect(url.searchParams.get("utm_campaign")).toBe("winter");
    expect(url.searchParams.has("fbclid")).toBe(false);
    expect(new URL(withCalendarPrefill("https://app.cal.com/team/erstgespraech", { email: "ada@example.com" })).searchParams.get("email")).toBe("ada@example.com");
  });

  it("übernimmt keine ungültige E-Mail und überschreibt keine vorhandenen UTM-Werte", () => {
    const url = new URL(withCalendarPrefill("https://calendly.com/a/b?utm_source=flyer", { name: "", email: "keine-mail" }, "?utm_source=meta"));
    expect(url.searchParams.has("name")).toBe(false);
    expect(url.searchParams.has("email")).toBe(false);
    expect(url.searchParams.get("utm_source")).toBe("flyer");
  });

  it("lässt fremde Hosts und kaputte Adressen unverändert", () => {
    expect(withCalendarPrefill("https://example.com/kalender", { name: "Ada" })).toBe("https://example.com/kalender");
    expect(withCalendarPrefill("http://calendly.com/a", { name: "Ada" })).toBe("http://calendly.com/a");
    expect(withCalendarPrefill("kein link", { name: "Ada" })).toBe("kein link");
  });

  it("nennt im Einwilligungshinweis nur übermittelte Angaben", () => {
    expect(calendarPrefillNotice({ name: "Ada", email: "ada@example.com" })).toBe("Zum Vorausfüllen werden dabei dein Name und deine E-Mail-Adresse aus diesem Formular übermittelt.");
    expect(calendarPrefillNotice({ email: "ada@example.com" })).toBe("Zum Vorausfüllen wird dabei deine E-Mail-Adresse aus diesem Formular übermittelt.");
    expect(calendarPrefillNotice({ name: " " })).toBeUndefined();
    expect(calendarPrefillNotice(undefined)).toBeUndefined();
  });
});
