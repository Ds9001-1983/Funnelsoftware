/**
 * Einzugsgebiet für Anfrage-Funnels: Betriebe arbeiten nur in bestimmten
 * Postleitzahlen. Erlaubt sind einzelne PLZ ("42103"), Präfixe ("42", "421")
 * und Bereiche ("40210-40629"), getrennt durch Komma, Semikolon oder Zeilen.
 * Bewusst ohne Geodaten: Präfixe decken Leitregionen ab und bleiben prüfbar.
 */

export type ServiceAreaRule =
  | { kind: "prefix"; value: string }
  | { kind: "range"; from: number; to: number; length: number };

export interface ParsedServiceArea {
  rules: ServiceAreaRule[];
  /** Einträge, die nicht verstanden wurden (für den Hinweis im Editor). */
  invalid: string[];
}

export const POSTAL_CODE_PATTERN = /^\d{4,5}$/;
const MAX_ENTRIES = 500;

/** Entfernt Leerzeichen und ein vorangestelltes Länderkürzel wie "D-" oder "DE ". */
export function normalizePostalCode(value: string): string {
  return value.trim().replace(/^(?:d|de|a|at|ch)[\s-]*/i, "").replace(/\s+/g, "");
}

export function parseServiceArea(text: string | undefined | null): ParsedServiceArea {
  const rules: ServiceAreaRule[] = [];
  const invalid: string[] = [];
  const entries = (text ?? "").split(/[\n,;]+/).map(entry => entry.trim()).filter(Boolean).slice(0, MAX_ENTRIES);
  for (const entry of entries) {
    const range = entry.match(/^(\d{4,5})\s*[-–]\s*(\d{4,5})$/);
    if (range) {
      const [, from, to] = range;
      if (from.length === to.length && Number(from) <= Number(to)) {
        rules.push({ kind: "range", from: Number(from), to: Number(to), length: from.length });
        continue;
      }
    } else if (/^\d{1,5}$/.test(entry)) {
      rules.push({ kind: "prefix", value: entry });
      continue;
    }
    invalid.push(entry);
  }
  return { rules, invalid };
}

/**
 * Erwartete Länge der PLZ: Bereiche geben sie vor ("8000-8099" = Schweiz/Österreich),
 * Präfixe gelten für fünfstellige deutsche PLZ. So rutscht eine vertippte
 * vierstellige Eingabe ("4210" statt "42103") nicht als Treffer durch.
 */
function allowedLengths(parsed: ParsedServiceArea): Set<number> {
  const lengths = new Set<number>();
  for (const rule of parsed.rules) lengths.add(rule.kind === "range" ? rule.length : 5);
  return lengths;
}

/** Leeres Einzugsgebiet bedeutet: keine Einschränkung. */
export function isInServiceArea(postalCode: string, area: ParsedServiceArea | string | undefined | null): boolean {
  const parsed = typeof area === "string" || area == null ? parseServiceArea(area) : area;
  if (!parsed.rules.length) return true;
  const code = normalizePostalCode(postalCode);
  if (!POSTAL_CODE_PATTERN.test(code) || !allowedLengths(parsed).has(code.length)) return false;
  return parsed.rules.some(rule => rule.kind === "prefix"
    ? code.startsWith(rule.value)
    : code.length === rule.length && Number(code) >= rule.from && Number(code) <= rule.to);
}

export const DEFAULT_OUTSIDE_AREA_MESSAGE = "Leider sind wir in Ihrer Region nicht tätig. Bitte prüfen Sie Ihre Postleitzahl.";
