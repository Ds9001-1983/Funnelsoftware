import { test, expect } from "@playwright/test";
import pg from "pg";
import { E2E_DATABASE_URL } from "./helpers/env";
import { registerAndVerify, createPublishedFunnel, getCsrfToken } from "./helpers/api";
import { closePool } from "./helpers/db";
import { makeSlug, runId } from "./helpers/unique";

test.afterAll(closePool);

/**
 * Meldeweg nach Art. 16 DSA: Ein Besucher ohne Konto meldet einen Funnel, der
 * Admin prüft und sperrt ihn. Der Funnel ist danach nicht mehr öffentlich.
 */
test("Inhalt melden: Besucher meldet ohne Konto, Admin sperrt den Funnel", async ({ page, browser }) => {
  test.setTimeout(90_000);
  const db = new pg.Pool({ connectionString: E2E_DATABASE_URL, max: 1 });
  const silence = () => {
    localStorage.setItem("onboarding-completed", "true");
    localStorage.setItem("trichterwerk-cookie-consent", "true");
  };
  const visitorContext = await browser.newContext();
  const adminContext = await browser.newContext();
  try {
    await page.addInitScript(silence);
    await visitorContext.addInitScript(silence);
    await adminContext.addInitScript(silence);
    await registerAndVerify(page.request);
    const id = runId();
    const funnel = await createPublishedFunnel(page.request, { name: `Gemeldet ${id}`, slug: makeSlug(id) });

    // Besucher: Der Funnel-Fuß verlinkt den Meldeweg mit vorausgefüllter Adresse.
    const visitor = await visitorContext.newPage();
    await visitor.goto(`/f/${funnel.slug}`);
    const link = visitor.getByTestId("link-report-content");
    await expect(link).toBeVisible();
    const href = await link.getAttribute("href");
    expect(href).toMatch(/^https:\/\/trichterwerk\.de\/inhalt-melden\?url=/);
    const funnelUrl = new URL(href!).searchParams.get("url")!;
    expect(funnelUrl).toContain(`/f/${funnel.slug}`);

    // Das Formular lokal öffnen (der Link zeigt auf die Produktion).
    await visitor.goto(`/inhalt-melden?url=${encodeURIComponent(funnelUrl)}`);
    await expect(visitor.getByLabel(/Adresse \(URL\) des Inhalts/)).toHaveValue(funnelUrl);
    await visitor.getByRole("combobox", { name: "Kategorie" }).click();
    await visitor.getByRole("option", { name: "Betrug, Phishing oder Schadsoftware" }).click();
    await visitor.getByLabel(/Warum ist der Inhalt/).fill("Der Funnel fragt unter falschem Namen Bankdaten ab (Phishing).");
    await visitor.getByLabel(/Dein Name/).fill("Erika Muster");
    await visitor.getByLabel(/Deine E-Mail-Adresse/).fill(`melder-${id}@example.test`);
    // Ohne Bestätigung in gutem Glauben wird nichts gesendet.
    await visitor.getByTestId("button-submit-content-report").click();
    await expect(visitor.getByRole("alert")).toContainText("richtig und vollständig");
    await visitor.getByLabel(/in gutem Glauben/).check();
    await visitor.getByTestId("button-submit-content-report").click();
    const reference = (await visitor.getByTestId("content-report-reference").textContent())!;
    expect(reference).toMatch(/^TW-[A-Z2-9]{8}$/);

    // Admin: prüfen, sperren, offline nehmen.
    const admin = await registerAndVerify(adminContext.request);
    await db.query("UPDATE users SET is_admin = true WHERE email = $1", [admin.email]);
    const adminPage = await adminContext.newPage();
    await adminPage.goto("/admin");
    const card = adminPage.getByTestId("content-report-admin");
    const row = card.locator("tr", { hasText: reference });
    await expect(row).toContainText(`Gemeldet ${id}`);
    await row.getByRole("button", { name: "Prüfen" }).click();
    const dialog = adminPage.getByTestId("dialog-content-report");
    await expect(dialog).toContainText("Bankdaten");
    await dialog.getByRole("button", { name: "Gesperrt (Verstoß)" }).click();
    await dialog.getByRole("textbox", { name: /^Begründung/ }).fill("Phishing-Seite, die Bankdaten unter falschem Namen abfragt. Verstoß gegen § 263a StGB.");
    await expect(dialog.getByTestId("text-removal-effect")).toContainText("verhindert erneutes Veröffentlichen");
    await dialog.getByTestId("button-decide-report").click();
    await expect(adminPage.getByText("Entscheidung gespeichert", { exact: true })).toBeVisible();

    // Der Funnel ist offline, Inhalte bleiben beim Kunden erhalten.
    expect((await visitorContext.request.get(`/api/public/funnels/${funnel.slug}`)).status()).toBe(404);
    const stored = await db.query("SELECT status, name FROM funnels WHERE id = $1", [funnel.id]);
    expect(stored.rows[0]).toEqual({ status: "draft", name: `Gemeldet ${id}` });
    const decided = await db.query("SELECT status, decided_at IS NOT NULL AS decided FROM content_reports WHERE reference = $1", [reference]);
    expect(decided.rows[0]).toEqual({ status: "removed", decided: true });

    // Der Kunde kann den gesperrten Funnel weder erneut veröffentlichen noch duplizieren.
    const headers = { "X-CSRF-Token": await getCsrfToken(page.request) };
    const republish = await page.request.patch(`/api/funnels/${funnel.id}`, { headers, data: { status: "published" } });
    expect(republish.status()).toBe(403);
    expect(await republish.json()).toMatchObject({ code: "MODERATION_BLOCKED" });
    const clone = await page.request.post(`/api/funnels/${funnel.id}/clone`, { headers });
    expect(clone.status()).toBe(403);
    expect((await visitorContext.request.get(`/api/public/funnels/${funnel.slug}`)).status()).toBe(404);
  } finally {
    await db.end();
    await visitorContext.close();
    await adminContext.close();
  }
});
