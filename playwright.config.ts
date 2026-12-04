import { defineConfig, devices } from "@playwright/test";
import { E2E_BASE_URL, E2E_DATABASE_URL, E2E_PORT } from "./tests-e2e/helpers/env";

/**
 * Playwright-Konfiguration für End-to-End-Tests.
 *
 * Lokal ausführen:
 *   npm run test:e2e:install  # einmalig: Chromium herunterladen
 *   E2E_DATABASE_URL=postgresql://testuser@127.0.0.1:55437/funnelsoftware_e2e npm run test:e2e
 *
 * E2E_DATABASE_URL muss explizit auf eine lokale Wegwerf-Datenbank zeigen.
 * Der Runner prüft das Ziel und startet mit einer eigenen Umgebung ohne .env.
 * Fremde laufende Server werden nicht wiederverwendet. In CI übernimmt ein
 * Postgres-Service-Container die DB (siehe .github/workflows/ci.yml).
 */
export default defineConfig({
  testDir: "./tests-e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: process.env.CI ? "github" : "html",
  use: {
    baseURL: E2E_BASE_URL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "publication-legal",
      testMatch: "**/publication-legal.spec.ts",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "chromium",
      testIgnore: ["**/recruiting-*.spec.ts", "**/kanban-usability.spec.ts", "**/funnel-handover.spec.ts", "**/content-report.spec.ts", "**/account-export.spec.ts", "**/api-keys.spec.ts", "**/account-deletion.spec.ts", "**/subject-export.spec.ts", "**/retention.spec.ts", "**/analytics-retention.spec.ts", "**/publication-legal.spec.ts", "**/platform-privacy.spec.ts"],
      use: { ...devices["Desktop Chrome"] },
    },
    {
      // Eigener Serverlauf: Diese Specs registrieren mehrere Konten (Agentur/Kunde,
      // Besucher/Admin) und blieben sonst nicht unter dem echten Auth-Limit.
      name: "accounts",
      testMatch: ["**/funnel-handover.spec.ts", "**/content-report.spec.ts", "**/account-export.spec.ts", "**/api-keys.spec.ts"],
      use: { ...devices["Desktop Chrome"] },
    },
    {
      // Separate server lifetime keeps fixture registrations below the real auth limit.
      name: "recruiting",
      testMatch: ["**/recruiting-*.spec.ts", "**/kanban-usability.spec.ts"],
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "platform-privacy",
      testMatch: "**/platform-privacy.spec.ts",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "account-deletion",
      testMatch: "**/account-deletion.spec.ts",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "subject-export",
      testMatch: "**/subject-export.spec.ts",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "retention",
      testMatch: "**/retention.spec.ts",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "analytics-retention",
      testMatch: "**/analytics-retention.spec.ts",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "npm run test:e2e:server",
    url: `${E2E_BASE_URL}/api/health`,
    reuseExistingServer: false,
    gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 },
    // ensure-db + drizzle-kit push + Vite-Boot brauchen mehr als den Default.
    timeout: 180_000,
    env: {
      E2E_DATABASE_URL,
      BUILDER_LAYOUT_EDITOR: process.env.BUILDER_LAYOUT_EDITOR ?? "false",
      BUILDER_ROUTING_EDITOR: process.env.BUILDER_ROUTING_EDITOR ?? "false",
      BUILDER_PERSONALIZATION_EDITOR: process.env.BUILDER_PERSONALIZATION_EDITOR ?? "false",
      BUILDER_LIBRARY_EDITOR: process.env.BUILDER_LIBRARY_EDITOR ?? "false",
      E2E_PORT: String(E2E_PORT),
      PLAYWRIGHT_BASE_URL: E2E_BASE_URL,
    },
  },
});
