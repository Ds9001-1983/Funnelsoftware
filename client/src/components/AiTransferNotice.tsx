import { Link } from "wouter";
import { aiInputGuidance, aiTransferSummary, aiRecipientLabel } from "@shared/ai-disclosure";
import type { AiCredentialStatus } from "@shared/schema";

export function AiTransferNotice({ status }: { status: AiCredentialStatus | undefined }) {
  return (
    <aside className="rounded-lg border bg-muted/30 p-4 text-sm space-y-2" aria-label="Datenübermittlung an deinen KI-Anbieter">
      <p className="font-medium break-words">Hinterlegter Anbieter: {aiRecipientLabel(status)}</p>
      <p className="text-muted-foreground">{aiTransferSummary}</p>
      <p className="text-muted-foreground">{aiInputGuidance}</p>
      <p className="text-muted-foreground">
        Verarbeitung, Speicherfristen und mögliche Drittlandübermittlungen richten sich auch nach deinem Anbieter und Vertrag.{" "}
        <Link href="/datenschutz#ki" className="underline">Hinweise zur KI-Verarbeitung</Link>
      </p>
    </aside>
  );
}
