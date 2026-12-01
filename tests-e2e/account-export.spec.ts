import { test, expect } from "@playwright/test";
import { promises as fs } from "node:fs";
import { strFromU8, unzipSync } from "fflate";
import { registerAndVerify, createPublishedFunnel } from "./helpers/api";
import { closePool } from "./helpers/db";
import { makeSlug, runId } from "./helpers/unique";

test.afterAll(closePool);

/**
 * Anbieterwechsel (Data Act): Konto A lädt den vollständigen Export herunter,
 * Konto B spielt ihn wieder ein und erhält die Funnels als Entwürfe.
 */
test("Daten & Export: Export herunterladen und in einem anderen Konto importieren", async ({ page, browser }, info) => {
  test.setTimeout(90_000);
  const silence = () => {
    localStorage.setItem("onboarding-completed", "true");
    localStorage.setItem("trichterwerk-cookie-consent", "true");
  };
  const otherContext = await browser.newContext();
  try {
    await page.addInitScript(silence);
    await otherContext.addInitScript(silence);
    await registerAndVerify(page.request);
    const id = runId();
    const funnelName = `Exportfunnel ${id}`;
    await createPublishedFunnel(page.request, { name: funnelName, slug: makeSlug(id) });

    await page.goto("/settings?tab=data");
    const downloadPromise = page.waitForEvent("download");
    await page.getByTestId("button-export-account").click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^trichterwerk-export-\d{4}-\d{2}-\d{2}\.zip$/);
    const file = info.outputPath("export.zip");
    await download.saveAs(file);
    const entries = unzipSync(new Uint8Array(await fs.readFile(file)));
    expect(JSON.parse(strFromU8(entries["manifest.json"]))).toMatchObject({ format: "trichterwerk-export", counts: { funnels: 1 } });
    expect(Object.keys(entries)).toEqual(expect.arrayContaining(["LIESMICH.txt", "leads/leads.json"]));

    await registerAndVerify(otherContext.request);
    const other = await otherContext.newPage();
    await other.goto("/settings?tab=data");
    await other.getByTestId("input-import-file").setInputFiles(file);
    await expect(other.getByTestId("import-result")).toContainText("1 Funnel als Entwurf angelegt");
    const imported = await (await otherContext.request.get("/api/funnels")).json() as { name: string; status: string }[];
    expect(imported).toEqual([expect.objectContaining({ name: funnelName, status: "draft" })]);
  } finally {
    await otherContext.close();
  }
});
