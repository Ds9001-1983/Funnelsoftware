import { test, expect } from "@playwright/test";
import { changelog, formatChangelogDate } from "../shared/changelog";

/**
 * Startseite zeigt „Zuletzt aktualisiert am …“ mit dem neuesten Eintrag und
 * führt zur öffentlichen Neuigkeiten-Seite.
 */
test.describe("Neuigkeiten", () => {
  test("Startseite zeigt das letzte Update und verlinkt die Neuigkeiten", async ({ page }) => {
    await page.goto("/");
    const latest = changelog[0];
    const link = page.getByTestId("link-latest-update");
    await expect(link).toBeVisible();
    await expect(link).toContainText(`Zuletzt aktualisiert am ${formatChangelogDate(latest.date)}`);
    await expect(link).toContainText(latest.title);
    await expect(link.locator("time")).toHaveAttribute("datetime", latest.date);

    await link.click();
    await expect(page).toHaveURL(/\/neuigkeiten$/);
    await expect(page.locator("h1")).toContainText("Was sich bei Trichterwerk getan hat");
    await expect(page.getByTestId("changelog-list").locator("li")).toHaveCount(changelog.length);
  });

  test("Neuigkeiten sind ohne Anmeldung direkt erreichbar", async ({ page }) => {
    await page.goto("/neuigkeiten");
    await expect(page).toHaveURL(/\/neuigkeiten$/);
    await expect(page.getByRole("heading", { level: 2, name: changelog[0].title })).toBeVisible();
  });
});
