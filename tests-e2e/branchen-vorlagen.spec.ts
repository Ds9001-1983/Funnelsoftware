import { expect, test } from "@playwright/test";

// Die Vorlagen laufen auf der Detailseite als echter Funnel (Aufnahmemodus ohne Rahmen).
test("Kaminofen-Anfrage fragt Schornstein und Raumgröße ab und prüft die Postleitzahl", async ({ page }) => {
  await page.goto("/vorlagen/kaminofen-anfrage?video=1");
  await page.getByRole("button", { name: "Anfrage starten" }).click();
  await page.getByText("Neuer Kaminofen", { exact: true }).click();
  await page.getByRole("button", { name: "Weiter" }).click();
  await page.getByText("Ja, ein Schornstein ist vorhanden", { exact: true }).click();
  await page.getByRole("button", { name: "Weiter" }).click();
  await page.getByText("30 bis 60 m²", { exact: true }).click();
  await page.getByRole("button", { name: "Weiter" }).click();

  const postal = page.getByPlaceholder("Postleitzahl");
  await expect(postal).toHaveAttribute("inputmode", "numeric");
  await postal.fill("516");
  await page.getByRole("button", { name: "Weiter" }).click();
  await expect(page.getByText("Bitte geben Sie eine gültige Postleitzahl ein").first()).toBeVisible();
  await postal.fill("51643");
  await page.getByRole("button", { name: "Weiter" }).click();

  await expect(page.getByRole("heading", { name: "Wann soll der Ofen brennen?" })).toBeVisible();
  await page.getByText("Vor der nächsten Heizsaison", { exact: true }).click();
  await page.getByRole("button", { name: "Weiter" }).click();

  await expect(page.getByRole("heading", { name: "Wie erreichen wir Sie am besten?" })).toBeVisible();
  await expect(page.getByText("Ich bitte um einen Rückruf unter der angegebenen Telefonnummer zu meiner Anfrage.")).toBeVisible();
});

test("Terrassendach-Anfrage fragt Dachart, Breite und Eigentum ab", async ({ page }) => {
  await page.goto("/vorlagen/terrassendach-anfrage?video=1");
  await page.getByRole("button", { name: "Anfrage starten" }).click();
  await page.getByText("Lamellendach", { exact: true }).click();
  await page.getByRole("button", { name: "Weiter" }).click();
  await page.getByText("4 bis 6 Meter", { exact: true }).click();
  await page.getByRole("button", { name: "Weiter" }).click();

  const postal = page.getByPlaceholder("Postleitzahl");
  await expect(postal).toHaveAttribute("autocomplete", "postal-code");
  await postal.fill("42103");
  await page.getByRole("button", { name: "Weiter" }).click();

  await expect(page.getByRole("heading", { name: "Wann soll es losgehen?" })).toBeVisible();
  await page.getByText("In 1 bis 3 Monaten", { exact: true }).click();
  await page.getByRole("button", { name: "Weiter" }).click();
  await expect(page.getByRole("heading", { name: "Gehört Ihnen die Immobilie?" })).toBeVisible();
  await page.getByText("Ja, eine Eigentumswohnung", { exact: true }).click();
  await page.getByRole("button", { name: "Weiter" }).click();

  await expect(page.getByRole("heading", { name: "Wie erreichen wir Sie am besten?" })).toBeVisible();
  await expect(page.getByText("Ich bitte um einen Rückruf unter der angegebenen Telefonnummer zu meiner Anfrage.")).toBeVisible();
});
