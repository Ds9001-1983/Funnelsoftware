import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";

/**
 * Ausgehende Anfragen an vom Kunden gewählte Adressen (Lead-Webhooks, eigene
 * KI-Endpunkte). Schützt vor SSRF: Der Server darf darüber keine internen
 * Dienste erreichen, auch nicht über DNS-Namen, die auf interne Adressen zeigen,
 * über DNS-Rebinding oder über Weiterleitungen.
 *
 * - Die Prüfung sitzt im DNS-Lookup der tatsächlich aufgebauten Verbindung.
 *   Zwischen Prüfung und Verbindung kann die Adresse nicht mehr wechseln.
 * - IP-Literale (ohne Lookup) werden vorab geprüft.
 * - Weiterleitungen werden nie verfolgt (node:http folgt keinen Redirects).
 * - Antworten sind in der Größe begrenzt.
 */

export class UnsafeTargetError extends Error {
  readonly code = "UNSAFE_TARGET";
  constructor(message = "Zieladresse ist nicht erlaubt.") {
    super(message);
    this.name = "UnsafeTargetError";
  }
}

// Getrennte Listen: Node prüft IPv4-Adressen sonst auch gegen IPv6-Regeln wie
// ::ffff:0:0/96 und würde damit jede IPv4-Adresse sperren.
const blockedV4 = new net.BlockList();
const blockedV6 = new net.BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8], // "dieses" Netz
  ["10.0.0.0", 8], // privat
  ["100.64.0.0", 10], // Carrier-Grade-NAT
  ["127.0.0.0", 8], // Loopback
  ["169.254.0.0", 16], // Link-Local inkl. Cloud-Metadaten (169.254.169.254)
  ["172.16.0.0", 12], // privat
  ["192.0.0.0", 24], // IETF-Protokollzuweisungen
  ["192.0.2.0", 24], // Dokumentation
  ["192.88.99.0", 24], // 6to4-Relay
  ["192.168.0.0", 16], // privat
  ["198.18.0.0", 15], // Benchmark
  ["198.51.100.0", 24], // Dokumentation
  ["203.0.113.0", 24], // Dokumentation
  ["224.0.0.0", 4], // Multicast
  ["240.0.0.0", 4], // reserviert inkl. Broadcast
] as const) {
  blockedV4.addSubnet(address, prefix, "ipv4");
}
for (const [address, prefix] of [
  ["::", 128], // unspezifiziert
  ["::1", 128], // Loopback
  ["::ffff:0:0", 96], // IPv4-gemappt (würde IPv4-Sperren umgehen)
  ["64:ff9b::", 96], // NAT64 (bettet IPv4 ein)
  ["64:ff9b:1::", 48], // lokales NAT64
  ["100::", 64], // Discard
  ["2001::", 32], // Teredo (bettet IPv4 ein)
  ["2001:db8::", 32], // Dokumentation
  ["2002::", 16], // 6to4 (bettet IPv4 ein)
  ["fc00::", 7], // Unique Local
  ["fe80::", 10], // Link-Local
  ["fec0::", 10], // Site-Local (veraltet)
  ["ff00::", 8], // Multicast
] as const) {
  blockedV6.addSubnet(address, prefix, "ipv6");
}

/** True nur für öffentlich routbare IPv4-/IPv6-Adressen. */
export function isPublicAddress(address: string): boolean {
  const family = net.isIP(address);
  if (family === 4) return !blockedV4.check(address, "ipv4");
  if (family === 6) return !blockedV6.check(address, "ipv6");
  return false;
}

type LookupCallback = (err: NodeJS.ErrnoException | null, address?: string | dns.LookupAddress[], family?: number) => void;
type Resolver = (hostname: string, options: dns.LookupAllOptions, callback: (err: NodeJS.ErrnoException | null, addresses: dns.LookupAddress[]) => void) => void;

const systemResolver: Resolver = (hostname, options, callback) => dns.lookup(hostname, options, callback);

/**
 * DNS-Lookup für net/tls: löst alle Adressen auf und bricht ab, sobald eine
 * davon nicht öffentlich ist. Liefert je nach Aufruf eine oder alle Adressen.
 */
export function createSafeLookup(resolve: Resolver = systemResolver) {
  return (hostname: string, options: dns.LookupOptions | number | undefined, callback: LookupCallback): void => {
    const opts: dns.LookupOptions = typeof options === "number" ? { family: options } : { ...(options ?? {}) };
    resolve(hostname, { ...opts, all: true }, (err, addresses) => {
      if (err) return callback(err);
      if (!addresses?.length || addresses.some((a) => !isPublicAddress(a.address))) {
        return callback(new UnsafeTargetError() as unknown as NodeJS.ErrnoException);
      }
      if (opts.all) return callback(null, addresses);
      return callback(null, addresses[0].address, addresses[0].family);
    });
  };
}

const safeLookup = createSafeLookup();

export interface SafeFetchInit {
  method: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
  /** Größte erlaubte Antwort in Bytes (Standard 5 MB). */
  maxResponseBytes?: number;
}

export interface SafeFetchDeps {
  lookup: ReturnType<typeof createSafeLookup>;
  allowLiteral: (address: string) => boolean;
}

const NULL_BODY_STATUS = new Set([101, 204, 205, 304]);

/**
 * fetch-ähnliche Anfrage mit SSRF-Schutz. Liefert eine Standard-Response;
 * 3xx-Antworten werden unverändert zurückgegeben (nie verfolgt).
 */
export function safeFetch(
  input: string,
  init: SafeFetchInit,
  deps: SafeFetchDeps = { lookup: safeLookup, allowLiteral: isPublicAddress },
): Promise<Response> {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return Promise.reject(new UnsafeTargetError("Ungültige Zieladresse."));
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return Promise.reject(new UnsafeTargetError("Nur http- und https-Adressen sind erlaubt."));
  }
  if (url.username || url.password) {
    return Promise.reject(new UnsafeTargetError("Zieladressen dürfen keine Zugangsdaten enthalten."));
  }
  const host = url.hostname.replace(/^\[(.*)\]$/, "$1");
  if (net.isIP(host) && !deps.allowLiteral(host)) {
    return Promise.reject(new UnsafeTargetError());
  }

  const maxBytes = init.maxResponseBytes ?? 5 * 1024 * 1024;
  const transport = url.protocol === "https:" ? https : http;

  return new Promise<Response>((resolve, reject) => {
    if (init.signal?.aborted) return reject(abortError());
    const req = transport.request(
      url,
      {
        method: init.method,
        headers: init.headers,
        lookup: deps.lookup as unknown as net.LookupFunction,
        agent: false,
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        let tooLarge = false;
        res.on("data", (chunk: Buffer) => {
          if (tooLarge) return;
          size += chunk.length;
          if (size > maxBytes) {
            tooLarge = true;
            reject(new Error("Antwort des Ziels ist zu groß."));
            req.destroy();
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => {
          if (tooLarge) return;
          const status = res.statusCode ?? 502;
          const headers = new Headers();
          for (const [name, value] of Object.entries(res.headers)) {
            if (value === undefined) continue;
            for (const v of Array.isArray(value) ? value : [value]) headers.append(name, v);
          }
          resolve(new Response(NULL_BODY_STATUS.has(status) ? null : Buffer.concat(chunks), { status, headers }));
        });
        res.on("error", reject);
      },
    );
    const onAbort = () => req.destroy(abortError());
    init.signal?.addEventListener("abort", onAbort, { once: true });
    req.on("error", (err) => reject(err));
    req.on("close", () => init.signal?.removeEventListener("abort", onAbort));
    if (init.body !== undefined) req.write(init.body);
    req.end();
  });
}

function abortError(): Error {
  const err = new Error("Die Anfrage wurde abgebrochen.");
  err.name = "AbortError";
  return err;
}
