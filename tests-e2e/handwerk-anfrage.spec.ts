import { expect, test } from "@playwright/test";

// Die Vorlage läuft auf der Detailseite als echter Funnel (Aufnahmemodus ohne Rahmen).
test("Handwerk-Anfrage prüft die Postleitzahl und dokumentiert den Rückrufwunsch", async ({ page }) => {
  await page.goto("/vorlagen/handwerk-anfrage?video=1");
  await page.getByRole("button", { name: "Anfrage starten" }).click();
  await page.getByText("Kaminofen oder Kamin", { exact: true }).click();
  await page.getByRole("button", { name: "Weiter" }).click();

  const postal = page.getByPlaceholder("Postleitzahl");
  await expect(postal).toHaveAttribute("inputmode", "numeric");
  await expect(postal).toHaveAttribute("autocomplete", "postal-code");
  await postal.fill("421");
  await page.getByRole("button", { name: "Weiter" }).click();
  await expect(page.getByText("Bitte geben Sie eine gültige Postleitzahl ein").first()).toBeVisible();
  await postal.fill("42103");
  await page.getByRole("button", { name: "Weiter" }).click();
  await expect(page.getByRole("heading", { name: "Wann soll es losgehen?" })).toBeVisible();
  await page.getByText("So schnell wie möglich", { exact: true }).click();
  await page.getByRole("button", { name: "Weiter" }).click();
  await page.getByText("Ja, ich bin Eigentümer", { exact: true }).click();
  await page.getByRole("button", { name: "Weiter" }).click();

  await expect(page.getByRole("heading", { name: "Wie erreichen wir Sie am besten?" })).toBeVisible();
  await expect(page.getByText("Ich bitte um einen Rückruf unter der angegebenen Telefonnummer zu meiner Anfrage.")).toBeVisible();
});
