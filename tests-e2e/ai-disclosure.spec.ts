import { test, expect, type Page } from "@playwright/test";

async function mock(page: Page, configured = true) {
  const writes: { path: string; data: unknown }[] = [];
  const errors: string[] = [];
  let failStatus = false;
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/api/**", async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() !== "GET") writes.push({ path, data: request.postDataJSON() });
    if (path === "/api/auth/user") return route.fulfill({ json: { user: { id: 1, username: "synthetic", email: "synthetic@example.test", isPro: true, plan: "pro", emailVerifiedAt: "2026-11-01T00:00:00Z" } } });
    if (path === "/api/ai/credentials") return failStatus
      ? route.fulfill({ status: 503, json: { error: "Status nicht verfügbar" } })
      : route.fulfill({ json: configured ? { configured: true, provider: "openai-compatible", model: "synthetic-model", baseUrl: "https://provider.example.test/v1", keyLast4: "fake" } : { configured: false } });
    if (path === "/api/ai/generate-funnel") return route.fulfill({ status: 502, json: { code: "AI_PROVIDER_ERROR", error: "Synthetischer Anbieterfehler" } });
    if (path === "/api/ai/test-key") return route.fulfill({ json: { ok: true } });
    return route.fulfill({ json: {} });
  });
  return { writes, errors, failStatus: (value: boolean) => { failStatus = value; } };
}

async function openGenerator(page: Page) {
  await page.goto("/funnels/new");
  await page.getByText("Funnel per KI generieren", { exact: true }).click();
  await page.getByTestId("button-continue").click();
  await page.getByTestId("input-ai-description").fill("Ein allgemeines Kursangebot für Unternehmen");
}

for (const width of [1440, 390]) {
  test(`KI zeigt Empfänger vor der bewussten Übermittlung (${width}px)`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    const state = await mock(page);
    await openGenerator(page);
    const notice = page.getByRole("complementary", { name: "Datenübermittlung an deinen KI-Anbieter" });
    await expect(notice).toContainText("provider.example.test");
    await expect(notice).toContainText("nicht automatisch ausgelesen");
    await expect(notice.getByRole("link")).toHaveAttribute("href", "/datenschutz#ki");
    expect(state.writes).toEqual([]);
    await page.getByLabel("Zielgruppe (optional)").fill("Unternehmen");
    await page.getByLabel("Funnel-Name (optional)").fill("Nur lokal verwenden");
    await notice.screenshot({ path: info.outputPath("ai-transfer-notice.png") });
    await page.getByTestId("button-generate-ai").click();
    await expect(page.getByText("Synthetischer Anbieterfehler", { exact: true })).toBeVisible();
    expect(state.writes).toEqual([{ path: "/api/ai/generate-funnel", data: { description: "Ein allgemeines Kursangebot für Unternehmen", audience: "Unternehmen", pageCount: 5 } }]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(state.errors).toEqual([]);
  });

  test(`Datenschutzhinweise erklären KI, Speicherung und Sentry (${width}px)`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    const state = await mock(page);
    await page.goto("/datenschutz#ki");
    await expect(page.locator("#ki")).toContainText("ersten 200 Zeichen");
    await expect(page.locator("#ki")).toContainText("API-Kompatibilität bedeutet keine Verarbeitung durch OpenAI");
    await expect(page.locator("#server-fehler")).toContainText("feste Fehlerkategorien");
    await page.locator("#ki").screenshot({ path: info.outputPath("privacy-ai.png") });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(state.writes).toEqual([]);
    expect(state.errors).toEqual([]);
  });
}

test("ohne Anbieter bleibt Generierung gesperrt", async ({ page }) => {
  const state = await mock(page, false);
  await openGenerator(page);
  await expect(page.getByText("Kein Anbieter verbunden", { exact: false })).toBeVisible();
  await expect(page.getByTestId("button-generate-ai")).toBeDisabled();
  expect(state.writes).toEqual([]);
});

test("Statusfehler verhindert Versand bis zur erfolgreichen erneuten Abfrage", async ({ page }) => {
  const state = await mock(page);
  state.failStatus(true);
  await openGenerator(page);
  await expect(page.getByRole("button", { name: "Erneut laden" })).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId("button-generate-ai")).toBeDisabled();
  state.failStatus(false);
  await page.getByRole("button", { name: "Erneut laden" }).click();
  await expect(page.getByTestId("button-generate-ai")).toBeEnabled();
  expect(state.writes).toEqual([]);
});

test("Verbindungstest nennt den gespeicherten Empfänger und startet nur per Klick", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const state = await mock(page);
  await page.goto("/settings?tab=ai");
  await expect(page.getByText("Verbindungstest für:", { exact: false })).toContainText("provider.example.test");
  await expect(page.getByText("Speichern allein sendet noch keine Anfrage", { exact: false })).toBeVisible();
  await page.getByLabel("Modell", { exact: true }).fill("noch-nicht-gespeichert");
  expect(state.writes).toEqual([]);
  await page.getByRole("button", { name: "Verbindung testen", exact: true }).click();
  await expect(page.getByText("Verbindung erfolgreich")).toBeVisible();
  expect(state.writes).toEqual([{ path: "/api/ai/test-key", data: null }]);
  expect(state.errors).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
