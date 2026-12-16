import { comparisonReviewDate, comparisonScope } from "./comparison-evidence";
/**
 * React-freie HTML-String-Renderer für den <noscript data-seo>-Block der
 * Marketing-Seiten (Marker <!--SSR-CONTENT--> in client/index.html, ersetzt
 * von server/static.ts beim Start).
 *
 * Zweck: Bing, LLM-Crawler (GPTBot, ClaudeBot, PerplexityBot) und Share-Bots
 * rendern kein JavaScript — sie sahen bisher nur Meta-Tags und einen leeren
 * <body>. Dieser Block liefert ihnen den Kerninhalt (H1, Intro, Tabellen,
 * FAQs) als statisches HTML.
 *
 * WICHTIG (kein Cloaking): Es werden ausschließlich Texte aus denselben
 * Registries gerendert, die auch die React-Seiten anzeigen — der noscript-
 * Inhalt ist eine TEILMENGE des sichtbaren Inhalts. shared/seo-routes.test.ts
 * prüft das stichprobenartig.
 */

import type { AudiencePageContent, ComparisonPageContent, ComparisonPricePlan } from "./seo-content";
import { doneForYouHint, type SeoFaq } from "./seo-links";
import type { TemplateMeta } from "./template-meta";

/** Minimales HTML-Escaping (shared — bewusst ohne Server-Import). */
function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function faqsHtml(faqs: SeoFaq[]): string {
  return faqs
    .map((f) => `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p>`)
    .join("");
}

function cellText(value: boolean | string): string {
  if (typeof value === "boolean") return value ? "Ja" : "Nein";
  return esc(value);
}

/** Spalten der Tarifübersicht. Dieselben Titel nutzt die React-Seite. */
export const priceOverviewColumns = [
  "Tarif",
  "Monatszahlung",
  "Jahreszahlung (pro Monat)",
  "Live-Funnels",
  "Leads pro Monat",
  "Nutzer",
] as const;

/** Werte eines Tarifs in der Reihenfolge von priceOverviewColumns. */
export function priceOverviewCells(plan: ComparisonPricePlan): string[] {
  return [plan.plan, plan.monthly, plan.yearly, plan.liveFunnels, plan.leads, plan.seats];
}

function priceOverviewHtml(c: ComparisonPageContent): string[] {
  const overview = c.priceOverview;
  if (!overview) return [];
  const rows = overview.plans
    .map((plan) => `<tr>${priceOverviewCells(plan).map((cell) => `<td>${esc(cell)}</td>`).join("")}</tr>`)
    .join("");
  return [
    `<h2>${esc(overview.title)}</h2>`,
    `<p>${esc(overview.intro)}</p>`,
    `<table><thead><tr>${priceOverviewColumns.map((column) => `<th>${esc(column)}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table>`,
    `<ul>${overview.notes.map((note) => `<li>${esc(note)}</li>`).join("")}</ul>`,
    `<p>${esc(overview.ownOffer)}</p>`,
  ];
}

export function renderComparisonHtml(c: ComparisonPageContent): string {
  const rows = c.comparisonRows
    .map(
      (r) =>
        `<tr><td>${esc(r.label)}</td><td>${cellText(r.trichterwerk)}</td><td>${cellText(r.competitor)}</td></tr>`,
    )
    .join("");
  return [
    `<h1>${esc(c.h1)}</h1>`,
    ...c.intro.map((p) => `<p>${esc(p)}</p>`),
    `<p>${esc(c.verdict)}</p>`,
    `<table><thead><tr><th>Feature</th><th>Trichterwerk</th><th>${esc(c.competitorName)}</th></tr></thead><tbody>${rows}</tbody></table>`,
    `<p>${esc(comparisonScope)}</p>`,
    `<p>Quellen geprüft am <time datetime="${esc(c.evidence.reviewedOn)}">${esc(comparisonReviewDate(c.evidence.reviewedOn))}</time>: ${c.evidence.sources.map((source) => `<a href="${esc(source.url)}" target="_blank" rel="noopener noreferrer">${esc(source.label)}</a>`).join(" · ")}</p>`,
    ...priceOverviewHtml(c),
    `<h2>${esc(c.pricingComparison.title)}</h2>`,
    ...c.pricingComparison.text.map((p) => `<p>${esc(p)}</p>`),
    ...c.painPoints.map((p) => `<h2>${esc(p.title)}</h2><p>${esc(p.text)}</p>`),
    `<h2>${esc(c.honestSection.title)}</h2><p>${esc(c.honestSection.text)}</p>`,
    `<h2>Häufige Fragen</h2>`,
    faqsHtml(c.faqs),
  ].join("\n");
}

/** Hinweis „Lieber machen lassen?“, gleicher Text und Link wie DoneForYouHint auf der Seite. */
export function renderDoneForYouHintHtml(): string {
  const h = doneForYouHint;
  return `<h2>${esc(h.title)}</h2><p>${esc(h.text)} <a href="${esc(h.url)}" target="_blank" rel="noopener">${esc(h.linkLabel)}</a></p>`;
}

export function renderAudienceHtml(c: AudiencePageContent): string {
  return [
    `<h1>${esc(c.h1)}</h1>`,
    ...c.intro.map((p) => `<p>${esc(p)}</p>`),
    ...c.painPoints.map((p) => `<h2>${esc(p.title)}</h2><p>${esc(p.text)}</p>`),
    ...c.industries.map((i) => `<h3>${esc(i.title)}</h3><p>${esc(i.text)}</p>`),
    ...(c.doneForYou ? [renderDoneForYouHintHtml()] : []),
    `<h2>Häufige Fragen</h2>`,
    faqsHtml(c.faqs),
  ].join("\n");
}

export function renderTemplateHtml(t: TemplateMeta): string {
  return [
    `<h1>${esc(t.h1 ?? t.name)}</h1>`,
    `<p>${esc(t.benefit)}</p>`,
    ...(t.longDescription ?? []).map((p) => `<p>${esc(p)}</p>`),
    ...(t.useCases ?? []).map((u) => `<h3>${esc(u.title)}</h3><p>${esc(u.text)}</p>`),
    ...(t.faqs?.length ? [`<h2>Häufige Fragen zur Vorlage</h2>`, faqsHtml(t.faqs)] : []),
  ].join("\n");
}

/** Generischer Renderer für Seiten, die nur H1 + Absätze + FAQ brauchen. */
export function renderSimplePageHtml(
  h1: string,
  paragraphs: string[],
  faqs: SeoFaq[] = [],
): string {
  return [
    `<h1>${esc(h1)}</h1>`,
    ...paragraphs.map((p) => `<p>${esc(p)}</p>`),
    ...(faqs.length ? [`<h2>Häufige Fragen</h2>`, faqsHtml(faqs)] : []),
  ].join("\n");
}
