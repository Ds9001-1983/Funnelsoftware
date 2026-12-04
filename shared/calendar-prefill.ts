/**
 * Terminbuchung nach dem Formular: Calendly und Cal.com übernehmen Name und
 * E-Mail aus URL-Parametern (`name`, `email`). So muss niemand dieselben
 * Angaben zweimal tippen. UTM-Parameter der Funnel-Seite werden durchgereicht,
 * damit die Quelle der Buchung im Kalender-Tool sichtbar bleibt.
 */

export interface CalendarPrefill {
  name?: string | null;
  email?: string | null;
}

const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const;
const MAIL = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/;

function isCalendarHost(host: string): boolean {
  return host === "calendly.com" || host.endsWith(".calendly.com") || host === "cal.com" || host.endsWith(".cal.com");
}

/** Liefert die Embed-URL mit Vorbelegung; unbekannte Hosts bleiben unverändert. */
export function withCalendarPrefill(embedUrl: string, prefill: CalendarPrefill | undefined, pageSearch = ""): string {
  let url: URL;
  try {
    url = new URL(embedUrl);
  } catch {
    return embedUrl;
  }
  if (url.protocol !== "https:" || !isCalendarHost(url.hostname.toLowerCase())) return embedUrl;
  const name = prefill?.name?.trim().replace(/\s+/g, " ").slice(0, 100);
  const email = prefill?.email?.trim();
  if (name) url.searchParams.set("name", name);
  if (email && email.length <= 254 && MAIL.test(email)) url.searchParams.set("email", email);
  const page = new URLSearchParams(pageSearch);
  for (const key of UTM_KEYS) {
    const value = page.get(key)?.slice(0, 100);
    if (value && !url.searchParams.has(key)) url.searchParams.set(key, value);
  }
  return url.toString();
}

/** Ergänzung zum Einwilligungshinweis, wenn Angaben übermittelt werden. */
export function calendarPrefillNotice(prefill: CalendarPrefill | undefined): string | undefined {
  const fields = [prefill?.name?.trim() ? "dein Name" : null, prefill?.email?.trim() ? "deine E-Mail-Adresse" : null].filter(Boolean);
  if (!fields.length) return undefined;
  return `Zum Vorausfüllen ${fields.length > 1 ? "werden" : "wird"} dabei ${fields.join(" und ")} aus diesem Formular übermittelt.`;
}
