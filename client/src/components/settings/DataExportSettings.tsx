import { useRef, useState } from "react";
import { Download, Loader2, Upload } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { ImportResult } from "@shared/account-export";

/**
 * Daten & Export: vollständiger Kontoexport (ZIP, offene Formate) für
 * Anbieterwechsel und Sicherung sowie Import von Funnels aus einem Export.
 */
export function DataExportSettings() {
  const { toast } = useToast();
  const fileInput = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);

  async function importFile(file: File) {
    setImporting(true);
    setResult(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await apiRequest("POST", "/api/account/import", form);
      const data = (await res.json()) as ImportResult;
      setResult(data);
      queryClient.invalidateQueries({ queryKey: ["/api/funnels"] });
      toast({ title: "Import abgeschlossen", description: `${data.funnels} Funnel${data.funnels === 1 ? "" : "s"} als Entwurf angelegt, ${data.media} Medien übernommen.` });
    } catch (error) {
      toast({ title: "Import nicht möglich", description: (error as Error).message, variant: "destructive" });
    } finally {
      setImporting(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Download className="h-5 w-5" /> Alle Daten exportieren</CardTitle>
          <CardDescription>
            Ein ZIP-Archiv mit allen Daten deines Kontos in offenen Formaten, zum Beispiel für einen Anbieterwechsel
            oder als eigene Sicherung. Du kannst es jederzeit herunterladen, auch während einer Kündigungsfrist.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ul className="text-sm text-muted-foreground list-disc pl-5 space-y-1">
            <li>Alle Funnels als JSON: Seiten, Elemente, Design, A/B-Tests, Einstellungen, Domains und Recruiting-Konfiguration</li>
            <li>Alle Leads mit Antworten als JSON und je Funnel als CSV (Excel-tauglich)</li>
            <li>Deine Bilder und Audiodateien im Original, dazu Markenstile und eigene Seitenvorlagen</li>
            <li>Eine Beschreibung des Formats (LIESMICH.txt). Nicht enthalten sind Passwörter und Zugangsschlüssel.</li>
          </ul>
          <Button asChild data-testid="button-export-account">
            <a href="/api/account/export" download>
              <Download className="h-4 w-4 mr-2" />
              Export herunterladen (ZIP)
            </a>
          </Button>
          <p className="text-xs text-muted-foreground">
            Das Archiv enthält personenbezogene Daten deiner Leads. Bewahre es sicher auf und gib es nur an Anbieter
            weiter, mit denen du einen Auftragsverarbeitungsvertrag hast.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Upload className="h-5 w-5" /> Funnels importieren</CardTitle>
          <CardDescription>
            Spiele Funnels aus einem Trichterwerk-Export in dieses Konto ein, etwa beim Wechsel zwischen zwei Konten.
            Die Funnels werden als Entwürfe angelegt, Bilder neu gespeichert.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Leads, Domains, Integrationen sowie Impressums- und Datenschutzlinks werden nicht importiert. Prüfe diese
            Angaben vor dem Veröffentlichen. Höchstens 100 MB und 50 Funnels pro Datei.
          </p>
          <input
            ref={fileInput}
            type="file"
            accept=".zip,application/zip"
            className="hidden"
            data-testid="input-import-file"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void importFile(file);
            }}
          />
          <Button variant="outline" onClick={() => fileInput.current?.click()} disabled={importing} data-testid="button-import-account">
            {importing ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Upload className="h-4 w-4 mr-2" />}
            Exportdatei auswählen
          </Button>
          {result && (
            <div className="rounded-md border bg-muted/30 p-3 text-sm" data-testid="import-result">
              <p>{result.funnels} Funnel{result.funnels === 1 ? "" : "s"} als Entwurf angelegt, {result.media} Medien übernommen.</p>
              {result.skipped.length > 0 && (
                <ul className="mt-2 list-disc pl-5 text-muted-foreground">
                  {result.skipped.slice(0, 10).map((entry) => <li key={entry}>{entry}</li>)}
                </ul>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
