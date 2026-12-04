import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { E2E_DATABASE_URL } from "./helpers/env";
import { registerAndVerify } from "./helpers/api";
import { closePool } from "./helpers/db";
import { runId } from "./helpers/unique";

test.afterAll(closePool);

/**
 * Funnel-Bau per Schnittstelle (z. B. durch Claude): Ein API-Key legt Funnels an
 * und veröffentlicht sie ohne CSRF, kommt aber nicht an Leads, Konto oder Löschen.
 */
test("API-Key baut und veröffentlicht Funnels, mehr nicht", async ({ page, playwright }) => {
  test.setTimeout(90_000);
  const db = new pg.Pool({ connectionString: E2E_DATABASE_URL, max: 1 });
  const baseURL = test.info().project.use.baseURL;
  try {
    await page.addInitScript(() => {
      localStorage.setItem("onboarding-completed", "true");
      localStorage.setItem("trichterwerk-cookie-consent", "true");
    });
    const creds = await registerAndVerify(page.request);
    await db.query("UPDATE users SET is_admin = true WHERE email = $1", [creds.email]);

    await page.goto("/settings#api");
    await page.getByLabel("Name des API-Keys").fill("Claude Funnel-Bau");
    await page.getByRole("button", { name: "Erstellen" }).click();
    const key = await page.getByLabel("Neuer API-Key").inputValue();
    expect(key).toMatch(/^tw_live_[0-9a-f]{64}$/);
    await expect(page.getByText("Noch nicht genutzt")).toBeVisible();

    const api = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { Authorization: `Bearer ${key}` } });
    try {
      expect((await (await api.get("/api/auth/user")).json()).user.email).toBe(creds.email);
      const created = await api.post("/api/funnels", { data: {
        name: `Per API ${runId()}`,
        pages: [
          { id: "start", type: "welcome", title: "Willkommen", elements: [], buttonText: "Los" },
          { id: "kontakt", type: "contact", title: "Kontakt", elements: [
            { id: "plz", type: "input", label: "PLZ", required: true, validation: { type: "postalCode", serviceArea: "42" } },
            { id: "mail", type: "input", label: "E-Mail", required: true, mapToLeadField: "email", validation: { type: "email" } },
          ], buttonText: "Absenden" },
          { id: "danke", type: "thankyou", title: "Danke", elements: [] },
        ],
        theme: { primaryColor: "#B45309", backgroundColor: "#ffffff", textColor: "#1a1a1a", fontFamily: "Inter" },
      } });
      expect(created.status()).toBe(201);
      const funnel = await created.json();
      const current = await (await api.get(`/api/funnels/${funnel.id}`)).json();
      const published = await api.patch(`/api/funnels/${funnel.id}`, { data: {
        expectedVersion: current.editVersion, documentVersion: current.documentVersion, mutationId: randomUUID(), publish: true, status: "published",
        impressumUrl: "https://example.com/impressum", datenschutzUrl: "https://example.com/datenschutz",
      } });
      expect(published.status(), await published.text()).toBe(200);
      expect((await published.json()).status).toBe("published");

      for (const [method, url] of [["GET", "/api/leads"], ["DELETE", `/api/funnels/${funnel.id}`], ["GET", "/api/api-keys"], ["GET", "/api/account/export"]] as const) {
        const response = await api.fetch(url, { method });
        expect(response.status(), `${method} ${url}`).toBe(403);
        expect((await response.json()).code).toBe("API_KEY_SCOPE");
      }

      await page.reload();
      await expect(page.getByText(/Zuletzt genutzt/)).toBeVisible();
      page.once("dialog", dialog => dialog.accept());
      await page.getByRole("button", { name: "API-Key Claude Funnel-Bau löschen" }).click();
      await expect(page.getByText("Noch keine API-Keys erstellt.")).toBeVisible();
      expect((await api.get("/api/funnels")).status()).toBe(401);
    } finally {
      await api.dispose();
    }
  } finally {
    await db.end();
  }
});
