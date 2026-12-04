import { describe, expect, it } from "vitest";
import { isApiKeyRequestAllowed } from "./api-key-scope";

describe("API-Key-Berechtigungen", () => {
  it("erlaubt den Funnel-Bau, Kundenbereiche und Mailregeln", () => {
    for (const [method, path] of [
      ["GET", "/auth/user"], ["GET", "/funnels"], ["GET", "/funnels/12"], ["POST", "/funnels"], ["PATCH", "/funnels/12"],
      ["POST", "/funnels/12/clone"], ["POST", "/uploads"], ["GET", "/workspaces"], ["PUT", "/workspaces/3/funnels"],
      ["POST", "/workspaces/3/invitations"], ["PUT", "/recruiting/funnels/12/rules"], ["get", "/funnels/12/"],
    ]) expect(isApiKeyRequestAllowed(method, path), `${method} ${path}`).toBe(true);
  });

  it("sperrt Leads, Löschen, Konto, Abrechnung, Exporte, Schlüssel und Admin", () => {
    for (const [method, path] of [
      ["GET", "/leads"], ["GET", "/funnels/12/leads"], ["GET", "/workspaces/3/leads"], ["GET", "/recruiting/funnels/12/board"],
      ["DELETE", "/funnels/12"], ["DELETE", "/workspaces/3"], ["PATCH", "/auth/user"], ["POST", "/auth/logout"],
      ["GET", "/account/export"], ["POST", "/account/import"], ["GET", "/api-keys"], ["POST", "/api-keys"],
      ["GET", "/admin/users"], ["POST", "/billing/create-checkout"], ["PUT", "/ai/credentials"],
      ["GET", "/funnels/0"], ["GET", "/funnels/abc"], ["PATCH", "/funnels/12/restore"], ["POST", "/funnels/12/revisions/1/restore"],
    ]) expect(isApiKeyRequestAllowed(method, path), `${method} ${path}`).toBe(false);
  });
});
