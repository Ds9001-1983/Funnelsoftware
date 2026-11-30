import type { AiCredentialStatus } from "./schema";

export const aiTransferSummary = "Beim Generieren sendet Trichterwerk deine Beschreibung, Zielgruppe und Seitenzahl mit technischen Generierungsvorgaben an deinen hinterlegten KI-Anbieter. Gespeicherte Leads und Bewerbungen werden dafür nicht automatisch ausgelesen. Auch selbst eingefügte personenbezogene Angaben würden jedoch mitgesendet.";
export const aiInputGuidance = "Verwende allgemeine Angebotsbeschreibungen und Zielgruppen. Gib keine personenbezogenen Bewerberdaten, Gesundheitsdaten, Passwörter oder sonstigen Geheimnisse ein. Prüfe den erzeugten Entwurf vor der Veröffentlichung.";
export const aiStorageSummary = "Der erzeugte Funnel wird als Entwurf gespeichert; die ersten 200 Zeichen deiner Beschreibung werden zur Funnel-Beschreibung. Das Entfernen des API-Keys löscht weder diesen Funnel noch bereits an den Anbieter übermittelte Daten.";
export const aiTestSummary = "Speichern allein sendet noch keine Anfrage an den KI-Anbieter. „Verbindung testen“ nutzt die gespeicherte Verbindung und sendet einen kurzen technischen Testtext, deinen Modellnamen und den API-Key zur Authentifizierung. Auch dabei können beim Anbieter Kosten und Verbindungsdaten entstehen.";

export function aiRecipientLabel(status: AiCredentialStatus | undefined): string {
  if (!status?.configured) return "Kein Anbieter verbunden";
  if (status.provider === "anthropic") return "Anthropic (Claude API)";
  if (status.provider === "openai") return "OpenAI (API)";
  try {
    const url = new URL(status.baseUrl || "");
    return `Eigener Anbieter: ${url.host}`;
  } catch {
    return "Eigener Anbieter – Verbindung prüfen";
  }
}
