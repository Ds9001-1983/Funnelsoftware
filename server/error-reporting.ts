import type { ErrorEvent, NodeOptions } from "@sentry/node";
import { randomUUID } from "node:crypto";

const REPORT_MESSAGES = {
  "http-handler": "Trichterwerk: server request failed",
  "unhandled-rejection": "Trichterwerk: unhandled rejection",
} as const;

export type ServerErrorKind = keyof typeof REPORT_MESSAGES;

/** Only static incident categories leave the server. Never spread the SDK event:
 * arbitrary error strings, SQL, request context and future SDK fields may carry PII.
 */
export function minimizeErrorEvent(event: ErrorEvent): ErrorEvent | null {
  const kind = event.tags?.incident_kind;
  if (kind !== "http-handler" && kind !== "unhandled-rejection") return null;
  return {
    type: undefined,
    event_id: randomUUID().replaceAll("-", ""),
    timestamp: Date.now() / 1000,
    platform: "node",
    level: "error",
    message: REPORT_MESSAGES[kind],
    fingerprint: ["trichterwerk", kind],
    tags: { incident_kind: kind },
  };
}

export function privateSentryOptions(dsn: string): NodeOptions {
  return {
    dsn,
    defaultIntegrations: false,
    integrations: [],
    sendDefaultPii: false,
    sendClientReports: false,
    maxBreadcrumbs: 0,
    tracesSampleRate: 0,
    enableLogs: false,
    beforeSend: (event, hint) => {
      // Attachments travel outside the event in the SDK envelope.
      hint.attachments = [];
      return minimizeErrorEvent(event);
    },
  };
}

export function serverErrorReport(kind: ServerErrorKind) {
  return { message: REPORT_MESSAGES[kind], level: "error" as const, tags: { incident_kind: kind } };
}
