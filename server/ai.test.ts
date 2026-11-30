// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateFunnel, testConnection, type DecryptedCredential } from "./ai";
import { safeFetch, UnsafeTargetError } from "./safe-fetch";

// Eigene Endpunkte laufen über safeFetch (SSRF-Schutz); feste Anbieter über fetch.
vi.mock("./safe-fetch", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./safe-fetch")>()),
  safeFetch: vi.fn(),
}));
const safeFetchMock = vi.mocked(safeFetch);
import { aiCredentialInputSchema, generateFunnelInputSchema } from "@shared/schema";

const key = "synthetic-api-key-never-send";
const credential: DecryptedCredential = { provider: "openai", model: "synthetic-model", apiKey: key };
const input = { description: "Ein allgemeines Kursangebot", audience: "Unternehmen", pageCount: 3 };
const output = {
  pages: [
    { id: "1", type: "welcome", title: "Angebot", elements: [] },
    { id: "2", type: "contact", title: "Kontakt", elements: [] },
    { id: "3", type: "thankyou", title: "Danke", elements: [] },
  ],
  theme: { primaryColor: "#000000", backgroundColor: "#ffffff", textColor: "#000000", fontFamily: "Inter" },
};
const fetchMock = vi.fn<typeof fetch>();
const response = (content: string) => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
beforeEach(() => { fetchMock.mockReset(); safeFetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });
afterEach(() => vi.unstubAllGlobals());

describe("KI-Datenübermittlung", () => {
  it("sendet nur die vorgesehenen Eingaben und deaktiviert OpenAI-Ausgabespeicherung", async () => {
    fetchMock.mockResolvedValue(response(JSON.stringify(output)));
    const parsed = generateFunnelInputSchema.parse({ ...input, email: "not-sent@example.test", leads: ["private-lead"], name: "private-name" });
    await expect(generateFunnel(credential, parsed)).resolves.toEqual(output);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.openai.com/v1/chat/completions");
    expect(options?.redirect).toBe("error");
    const body = JSON.parse(String(options?.body));
    expect(body.store).toBe(false);
    expect(body.messages[1].content).toContain(input.description);
    expect(body.messages[1].content).toContain(input.audience);
    expect(body.messages[1].content).toContain("3 Seiten");
    expect(JSON.stringify(body)).not.toMatch(/private-lead|private-name|not-sent|synthetic-api-key/);
    expect(options?.headers).toMatchObject({ authorization: `Bearer ${key}` });
  });

  it("nutzt für Anthropic den festen Empfänger und nur dessen Authentifizierungsheader", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ content: [{ text: JSON.stringify(output) }] })));
    await generateFunnel({ ...credential, provider: "anthropic" }, input);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.anthropic.com/v1/messages");
    expect(options?.headers).toMatchObject({ "x-api-key": key });
    expect(options?.redirect).toBe("error");
    expect(String(options?.body)).not.toContain(key);
  });

  it("testet eine Verbindung ohne Funnel-Inhalte und ohne automatische Weiterleitung", async () => {
    fetchMock.mockResolvedValue(response('{"ok":true}'));
    await testConnection(credential);
    const options = fetchMock.mock.calls[0][1];
    expect(JSON.parse(String(options?.body)).messages[1].content).toBe("ping");
    expect(String(options?.body)).not.toContain(input.description);
    expect(options?.redirect).toBe("error");
  });

  it("verwendet beim eigenen Anbieter keinen stillen OpenAI-Fallback", async () => {
    await expect(testConnection({ ...credential, provider: "openai-compatible", baseUrl: null })).rejects.toMatchObject({ code: "AI_PROVIDER_ERROR" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("behält den konfigurierten Empfänger bei und verlangt keine OpenAI-spezifische Speicheroption", async () => {
    safeFetchMock.mockResolvedValue(response('{"ok":true}'));
    await testConnection({ ...credential, provider: "openai-compatible", baseUrl: "https://provider.example.test/v1/" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(safeFetchMock.mock.calls[0][0]).toBe("https://provider.example.test/v1/chat/completions");
    expect(JSON.parse(String(safeFetchMock.mock.calls[0][1]?.body))).not.toHaveProperty("store");
  });

  it("meldet einen eigenen Endpunkt, dessen Name auf ein internes Netz zeigt, ohne Details", async () => {
    safeFetchMock.mockRejectedValue(new UnsafeTargetError());
    await expect(testConnection({ ...credential, provider: "openai-compatible", baseUrl: "https://intern.example.test/v1" }))
      .rejects.toMatchObject({ code: "AI_PROVIDER_ERROR", message: "Base-URL darf nicht auf ein internes Netz zeigen." });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    "https://name:password@provider.example.test/v1",
    "https://provider.example.test/v1?api_key=secret",
    "https://provider.example.test/v1#secret",
  ])("lehnt Zugangsdaten und Parameter in Basisadressen auch für gespeicherte Verbindungen ab: %s", async (baseUrl) => {
    expect(aiCredentialInputSchema.safeParse({ ...credential, provider: "openai-compatible", baseUrl }).success).toBe(false);
    await expect(testConnection({ ...credential, provider: "openai-compatible", baseUrl })).rejects.toMatchObject({ code: "AI_PROVIDER_ERROR" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(safeFetchMock).not.toHaveBeenCalled();
  });

  it.each(["https://localhost/v1", "https://localhost./v1", "https://[::1]/v1", "https://192.168.1.2/v1"])("sendet nicht an die gesperrte lokale Adresse %s", async (baseUrl) => {
    await expect(testConnection({ ...credential, provider: "openai-compatible", baseUrl })).rejects.toMatchObject({ code: "AI_PROVIDER_ERROR" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(safeFetchMock).not.toHaveBeenCalled();
  });

  it("übernimmt keine Anbieter-Rohtexte in Fehler", async () => {
    fetchMock.mockResolvedValue(new Response("private-provider-secret", { status: 200 }));
    await expect(testConnection(credential)).rejects.toMatchObject({ code: "AI_PROVIDER_ERROR", message: "Ungültige Antwort des KI-Anbieters." });
    fetchMock.mockRejectedValue(new Error("private-network-secret"));
    await expect(testConnection(credential)).rejects.toMatchObject({ message: "KI-Anbieter nicht erreichbar." });
  });

  it("begrenzt die Schema-Reparatur auf einen weiteren Aufruf an denselben Anbieter", async () => {
    fetchMock.mockImplementation(async () => response("invalid-private-provider-output"));
    await expect(generateFunnel(credential, input)).rejects.toMatchObject({ code: "AI_INVALID_OUTPUT" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toBe(fetchMock.mock.calls[0][0]);
    expect(String(fetchMock.mock.calls[1][1]?.body)).not.toContain("invalid-private-provider-output");
  });
});
