// @vitest-environment node
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { createSafeLookup, isPublicAddress, safeFetch, UnsafeTargetError } from "./safe-fetch";
import { buildWebhookPayload, sendWebhook } from "./webhooks";

// Lokaler Testserver: Jede Anfrage, die hier ankommt, wäre ein SSRF-Treffer,
// außer im Testfall mit ausdrücklich erlaubter Testauflösung.
const received: { method?: string; url?: string; body: string }[] = [];
let server: http.Server;
let port: number;

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      received.push({ method: req.method, url: req.url, body });
      if (req.url === "/redirect") {
        res.writeHead(302, { location: "http://169.254.169.254/latest/meta-data/" });
        return res.end();
      }
      if (req.url === "/big") {
        res.writeHead(200, { "content-type": "text/plain" });
        return res.end("x".repeat(2048));
      }
      if (req.url === "/slow") return; // antwortet nie
      res.writeHead(200, { "content-type": "application/json", "x-test": "ja" });
      res.end(JSON.stringify({ ok: true, echo: body }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = (server.address() as AddressInfo).port;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));
afterEach(() => {
  received.length = 0;
  vi.restoreAllMocks();
});

/** Testauflösung: jeder Name zeigt auf den lokalen Testserver, Literale sind erlaubt. */
const permissive = {
  lookup: createSafeLookup((_host, _opts, cb) => cb(null, [{ address: "203.0.114.10", family: 4 }])),
  allowLiteral: () => true,
};

describe("isPublicAddress", () => {
  it.each([
    "127.0.0.1", "127.255.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.0.10",
    "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255", "198.18.0.1",
    "::1", "::", "fe80::1", "fc00::1", "fd12:3456::1", "ff02::1",
    "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:169.254.169.254", "64:ff9b::7f00:1", "2002:7f00:1::",
    "localhost", "not-an-ip", "",
  ])("sperrt %s", (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  it.each(["93.184.216.34", "1.1.1.1", "172.32.0.1", "2606:4700:4700::1111", "2001:4860:4860::8888"])(
    "erlaubt öffentliche Adresse %s",
    (address) => {
      expect(isPublicAddress(address)).toBe(true);
    },
  );
});

describe("createSafeLookup", () => {
  const run = (addresses: { address: string; family: number }[], options: object = {}) =>
    new Promise<{ err: unknown; address: unknown; family: unknown }>((resolve) => {
      createSafeLookup((_h, _o, cb) => cb(null, addresses))("example.test", options, (err, address, family) =>
        resolve({ err, address, family }),
      );
    });

  it("liefert die erste öffentliche Adresse", async () => {
    await expect(run([{ address: "93.184.216.34", family: 4 }])).resolves.toMatchObject({ err: null, address: "93.184.216.34", family: 4 });
  });

  it("liefert alle Adressen, wenn net danach fragt", async () => {
    const list = [{ address: "93.184.216.34", family: 4 }, { address: "2606:4700:4700::1111", family: 6 }];
    await expect(run(list, { all: true })).resolves.toMatchObject({ err: null, address: list });
  });

  it("bricht ab, sobald auch nur eine Adresse intern ist (DNS-Rebinding)", async () => {
    const result = await run([{ address: "93.184.216.34", family: 4 }, { address: "127.0.0.1", family: 4 }]);
    expect(result.err).toBeInstanceOf(UnsafeTargetError);
  });

  it("bricht bei leerer Auflösung ab", async () => {
    expect((await run([])).err).toBeInstanceOf(UnsafeTargetError);
  });
});

describe("safeFetch", () => {
  it("lehnt interne IP-Literale ab, ohne eine Verbindung aufzubauen", async () => {
    await expect(safeFetch(`http://127.0.0.1:${port}/`, { method: "GET" })).rejects.toBeInstanceOf(UnsafeTargetError);
    await expect(safeFetch(`http://[::1]:${port}/`, { method: "GET" })).rejects.toBeInstanceOf(UnsafeTargetError);
    expect(received).toHaveLength(0);
  });

  it("lehnt Namen ab, die auf interne Adressen auflösen (localhost)", async () => {
    await expect(safeFetch(`http://localhost:${port}/`, { method: "POST", body: "geheim" })).rejects.toBeInstanceOf(UnsafeTargetError);
    expect(received).toHaveLength(0);
  });

  it("lehnt andere Protokolle und Zugangsdaten in der Adresse ab", async () => {
    await expect(safeFetch("file:///etc/passwd", { method: "GET" })).rejects.toBeInstanceOf(UnsafeTargetError);
    await expect(safeFetch("https://user:pass@example.test/", { method: "GET" })).rejects.toBeInstanceOf(UnsafeTargetError);
    await expect(safeFetch("kein url", { method: "GET" })).rejects.toBeInstanceOf(UnsafeTargetError);
  });

  it("sendet Methode, Header und Body und liefert eine Standard-Response", async () => {
    const res = await safeFetch(`http://127.0.0.1:${port}/ziel`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: '{"a":1}',
    }, permissive);
    expect(res.status).toBe(200);
    expect(res.ok).toBe(true);
    expect(res.headers.get("x-test")).toBe("ja");
    await expect(res.json()).resolves.toEqual({ ok: true, echo: '{"a":1}' });
    expect(received).toEqual([{ method: "POST", url: "/ziel", body: '{"a":1}' }]);
  });

  it("folgt keinen Weiterleitungen", async () => {
    const res = await safeFetch(`http://127.0.0.1:${port}/redirect`, { method: "GET" }, permissive);
    expect(res.status).toBe(302);
    expect(received).toHaveLength(1);
  });

  it("begrenzt die Antwortgröße", async () => {
    await expect(safeFetch(`http://127.0.0.1:${port}/big`, { method: "GET", maxResponseBytes: 100 }, permissive)).rejects.toThrow(/zu groß/);
  });

  it("bricht über das AbortSignal ab", async () => {
    const ctrl = new AbortController();
    const pending = safeFetch(`http://127.0.0.1:${port}/slow`, { method: "GET", signal: ctrl.signal }, permissive);
    setTimeout(() => ctrl.abort(), 50);
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  });
});

describe("sendWebhook", () => {
  const payload = buildWebhookPayload(
    { uuid: "funnel-uuid", name: "Funnel" },
    { uuid: "lead-uuid", email: "lead@example.test", name: "Lead" },
  );

  it("schickt keine Lead-Daten an interne Ziele und loggt nur den Host", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await sendWebhook(`http://localhost:${port}/hooks/geheimes-token`, payload, "secret");
    expect(received).toHaveLength(0);
    const logged = warn.mock.calls.flat().join(" ");
    expect(logged).toContain(`localhost:${port}`);
    expect(logged).toContain("Ziel nicht erlaubt");
    expect(logged).not.toContain("geheimes-token");
    expect(logged).not.toContain("lead@example.test");
  });
});
