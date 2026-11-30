import { test, expect } from "@playwright/test";
import { registerAndVerify, createPublishedFunnel } from "./helpers/api";
import { closePool } from "./helpers/db";
import { makeSlug, runId } from "./helpers/unique";

test.afterAll(closePool);

/**
 * Agentur baut einen Funnel und übergibt ihn an den Kunden. Der Kunde nimmt im
 * Dashboard an und landet im Editor seiner eigenen Kopie.
 */
test("Funnel an Kunden übergeben und als Kunde annehmen", async ({ page, browser }) => {
  test.setTimeout(90_000);
  const silence = () => {
    localStorage.setItem("onboarding-completed", "true");
    localStorage.setItem("trichterwerk-cookie-consent", "true");
  };
  const customer = await browser.newContext();
  try {
    await page.addInitScript(silence);
    await customer.addInitScript(silence);
    await registerAndVerify(page.request);
    const client = await registerAndVerify(customer.request);
    const id = runId();
    const funnelName = `Kundenfunnel ${id}`;
    const funnel = await createPublishedFunnel(page.request, { name: funnelName, slug: makeSlug(id) });

    // Agentur: Übergabe aus der Funnel-Liste
    await page.goto("/funnels");
    await page.getByRole("button", { name: `Aktionen für ${funnelName}` }).first().click();
    await page.getByTestId(`menu-handover-${funnel.id}`).click();
    const dialog = page.getByTestId("dialog-funnel-handover");
    await expect(dialog).toContainText(funnelName);
    await dialog.getByTestId("input-handover-email").fill(client.email);
    await dialog.getByTestId("button-send-handover").click();
    await expect(page.getByText("Übergabe gesendet", { exact: true })).toBeVisible();
    await expect(dialog.getByTestId("list-handovers")).toContainText(client.email);
    await expect(dialog.getByTestId("list-handovers")).toContainText("Offen");

    // Kunde: Annahme im Dashboard
    const customerPage = await customer.newPage();
    await customerPage.goto("/dashboard");
    const incoming = customerPage.getByTestId("incoming-handovers");
    await expect(incoming).toContainText(`möchte dir den Funnel „${funnelName}“ übergeben`);
    await incoming.getByRole("button", { name: "Annehmen" }).click();
    await expect(customerPage).toHaveURL(/\/funnels\/\d+$/);
    const copyId = Number(customerPage.url().split("/").pop());
    expect(copyId).not.toBe(funnel.id);
    await expect(customerPage.getByText("Funnel übernommen", { exact: true })).toBeVisible();

    // Die Kopie gehört dem Kunden, ist Entwurf und ohne Rechtslinks der Agentur.
    const copy = await (await customer.request.get(`/api/funnels/${copyId}`)).json();
    expect(copy).toMatchObject({ name: funnelName, status: "draft", impressumUrl: null, datenschutzUrl: null });
    expect((await page.request.get(`/api/funnels/${copyId}`)).status()).toBe(404);

    // Agentur sieht den Status, die Karte beim Kunden ist weg.
    await page.reload();
    await page.getByRole("button", { name: `Aktionen für ${funnelName}` }).first().click();
    await page.getByTestId(`menu-handover-${funnel.id}`).click();
    await expect(page.getByTestId("list-handovers")).toContainText("Angenommen");
    await customerPage.goto("/dashboard");
    await expect(customerPage.getByRole("heading", { name: "Dashboard" })).toBeVisible();
    await expect(customerPage.getByTestId("incoming-handovers")).toHaveCount(0);
  } finally {
    await customer.close();
  }
});
