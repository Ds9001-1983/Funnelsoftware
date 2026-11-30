// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NodeClient, defaultStackParser, type Envelope, type ErrorEvent } from "@sentry/node";
import { minimizeErrorEvent, privateSentryOptions, serverErrorReport } from "./error-reporting";

const secret = "PRIVATE_CUSTOMER_DATA_7e91";
const sensitiveEvent: ErrorEvent = {
  type: undefined,
  message: secret,
  event_id: secret,
  exception: { values: [{ type: secret, value: secret, stacktrace: { frames: [{ filename: secret, function: secret, vars: { key: secret } }] } }] },
  request: { url: `https://example.test/${secret}`, data: secret, headers: { authorization: secret }, cookies: { session: secret } },
  user: { email: secret, ip_address: secret },
  contexts: { arbitrary: { prompt: secret } },
  extra: { sql: secret },
  breadcrumbs: [{ message: secret }],
  server_name: secret,
  release: secret,
  fingerprint: [secret],
  tags: { incident_kind: "http-handler", private: secret },
};

describe("Sentry-Datenminimierung", () => {
  it("entfernt auch unerwartete sensible Ereignisfelder und ersetzt Identifikatoren", () => {
    const event = minimizeErrorEvent(sensitiveEvent);
    expect(JSON.stringify(event)).not.toContain(secret);
    expect(event?.message).toBe("Trichterwerk: server request failed");
    expect(event?.event_id).toMatch(/^[a-f0-9]{32}$/);
    expect(event?.exception).toBeUndefined();
    expect(event?.request).toBeUndefined();
  });

  it("verwirft Ereignisse ohne bekannte feste Fehlerkategorie", () => {
    expect(minimizeErrorEvent({ ...sensitiveEvent, tags: undefined })).toBeNull();
    expect(minimizeErrorEvent({ ...sensitiveEvent, tags: { incident_kind: secret } })).toBeNull();
  });

  it("sendet auch im echten SDK-Umschlag keine Anfrageinhalte oder Anhänge", async () => {
    const sent: Envelope[] = [];
    const client = new NodeClient({
      ...privateSentryOptions("https://public@example.invalid/1"),
      stackParser: defaultStackParser,
      transport: () => ({
        send: async (envelope) => { sent.push(envelope); return { statusCode: 200 }; },
        flush: async () => true,
      }),
    });
    client.init();
    try {
      client.captureEvent(sensitiveEvent, { attachments: [{ filename: `${secret}.txt`, data: secret }] });
      await client.flush(2000);
      expect(sent).toHaveLength(1);
      expect(JSON.stringify(sent)).not.toContain(secret);
      expect(sent[0][1]).toHaveLength(1);
      expect(sent[0][1][0][0].type).toBe("event");
      client.captureEvent({ message: secret });
      await client.flush(2000);
      expect(sent).toHaveLength(1);
      client.captureEvent(serverErrorReport("unhandled-rejection"));
      await client.flush(2000);
      expect(sent).toHaveLength(2);
    } finally { await client.close(); }
  });
});
