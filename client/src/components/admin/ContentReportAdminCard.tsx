import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Flag, Loader2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import {
  categoryLabel, CONTENT_REPORT_STATUS_LABEL,
  type AdminContentReport, type ContentReportStatus,
} from "@shared/content-report";

type Filter = "open" | "decided" | "all";
type DecisionStatus = Exclude<ContentReportStatus, "received">;

const formatDate = (iso: string) => new Date(iso).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" });

/**
 * Meldungen rechtswidriger Inhalte (Art. 16/17 DSA): prüfen, entscheiden,
 * Funnel bei Bedarf offline nehmen und Beteiligte benachrichtigen.
 */
export function ContentReportAdminCard() {
  const [filter, setFilter] = useState<Filter>("open");
  const [selected, setSelected] = useState<AdminContentReport | null>(null);
  const { data, isLoading } = useQuery<{ reports: AdminContentReport[]; total: number }>({
    queryKey: ["/api/admin/content-reports", filter],
    queryFn: async () => {
      const res = await fetch(`/api/admin/content-reports?status=${filter}&limit=50`, { credentials: "include" });
      if (!res.ok) throw new Error("Meldungen konnten nicht geladen werden");
      return res.json();
    },
  });

  // Direktlink aus der Benachrichtigungsmail: /admin#meldung-<id>
  useEffect(() => {
    const match = /^#meldung-(\d+)$/.exec(window.location.hash);
    if (!match || !data) return;
    const report = data.reports.find((r) => r.id === Number(match[1]));
    if (report) setSelected(report);
  }, [data]);

  const reports = data?.reports ?? [];
  const filters: { key: Filter; label: string }[] = [
    { key: "open", label: "Offen" },
    { key: "decided", label: "Entschieden" },
    { key: "all", label: "Alle" },
  ];

  return (
    <Card className="mt-6" data-testid="content-report-admin">
      <CardHeader className="flex flex-row items-center justify-between gap-4 space-y-0">
        <CardTitle className="flex items-center gap-2">
          <Flag className="h-5 w-5" /> Inhaltsmeldungen
          {data ? <span className="text-sm font-normal text-muted-foreground">({data.total})</span> : null}
        </CardTitle>
        <div className="flex gap-1">
          {filters.map((f) => (
            <Button key={f.key} size="sm" variant={filter === f.key ? "default" : "outline"} onClick={() => setFilter(f.key)}>
              {f.label}
            </Button>
          ))}
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Wird geladen…</p>
        ) : reports.length === 0 ? (
          <p className="text-sm text-muted-foreground">{filter === "open" ? "Keine offenen Meldungen." : "Keine Meldungen in dieser Ansicht."}</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/30 text-left">
                  <th className="p-2 font-medium">Eingang</th>
                  <th className="p-2 font-medium">Aktenzeichen</th>
                  <th className="p-2 font-medium">Kategorie</th>
                  <th className="p-2 font-medium">Funnel</th>
                  <th className="p-2 font-medium">Status</th>
                  <th className="p-2 font-medium text-right">Aktion</th>
                </tr>
              </thead>
              <tbody>
                {reports.map((report) => (
                  <tr key={report.id} id={`meldung-${report.id}`} className="border-b last:border-0 align-top">
                    <td className="p-2 whitespace-nowrap">{formatDate(report.createdAt)}</td>
                    <td className="p-2 whitespace-nowrap font-mono">{report.reference}</td>
                    <td className="p-2">{categoryLabel(report.category)}</td>
                    <td className="p-2 break-all">{report.funnel ? `${report.funnel.name} (${report.funnel.ownerEmail})` : "nicht zugeordnet"}</td>
                    <td className="p-2"><Badge variant={report.status === "removed" ? "destructive" : "secondary"}>{CONTENT_REPORT_STATUS_LABEL[report.status]}</Badge></td>
                    <td className="p-2 text-right">
                      <Button size="sm" variant="outline" onClick={() => setSelected(report)} data-testid={`button-open-report-${report.id}`}>Prüfen</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
      <ContentReportDialog report={selected} onClose={() => setSelected(null)} />
    </Card>
  );
}

function ContentReportDialog({ report, onClose }: { report: AdminContentReport | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [status, setStatus] = useState<DecisionStatus>("in_review");
  const [note, setNote] = useState("");
  const [notifyReporter, setNotifyReporter] = useState(true);

  useEffect(() => {
    if (!report) return;
    setStatus(report.status === "received" ? "in_review" : report.status);
    setNote(report.decisionNote ?? "");
    setNotifyReporter(true);
  }, [report]);

  const decide = useMutation({
    mutationFn: async () => (await apiRequest("PATCH", `/api/admin/content-reports/${report!.id}`, {
      status, decisionNote: note, notifyReporter,
    })).json() as Promise<{ status: ContentReportStatus; unpublished: boolean; reporterNotified: boolean; ownerNotified: boolean | null }>,
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/content-reports"] });
      const parts = [
        result.status === "removed" ? (result.unpublished ? "Funnel offline genommen und gesperrt" : "Funnel gesperrt") : null,
        result.reporterNotified ? "meldende Person informiert" : null,
        result.ownerNotified ? "Kunde informiert" : null,
      ].filter(Boolean);
      toast({ title: "Entscheidung gespeichert", description: parts.length ? parts.join(", ") + "." : undefined });
      if (result.ownerNotified === false) {
        toast({
          title: "Kunde noch nicht informiert",
          description: "Die Begründung konnte nicht zugestellt werden. Sie wird automatisch stündlich erneut versendet.",
          variant: "destructive",
        });
      }
      onClose();
    },
    onError: (error: Error) => toast({ title: "Speichern nicht möglich", description: error.message, variant: "destructive" }),
  });

  const decided = status !== "in_review";
  const options: { value: DecisionStatus; label: string }[] = [
    { value: "in_review", label: "In Prüfung" },
    { value: "removed", label: "Gesperrt (Verstoß)" },
    { value: "rejected", label: "Kein Verstoß" },
  ];

  return (
    <Dialog open={!!report} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto" data-testid="dialog-content-report">
        {report && (
          <>
            <DialogHeader>
              <DialogTitle>Meldung {report.reference}</DialogTitle>
              <DialogDescription>
                Eingang {formatDate(report.createdAt)} · {categoryLabel(report.category)} · {CONTENT_REPORT_STATUS_LABEL[report.status]}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 text-sm">
              <p className="break-all"><strong>Adresse:</strong>{" "}
                <a className="underline" href={report.reportedUrl} target="_blank" rel="noopener noreferrer nofollow">{report.reportedUrl}</a>
              </p>
              <p><strong>Funnel:</strong> {report.funnel ? `${report.funnel.name} · Kunde ${report.funnel.ownerEmail} · Status ${report.funnel.status}${report.funnel.blocked ? " · gesperrt" : ""}` : "nicht zugeordnet (Adresse prüfen)"}</p>
              <p><strong>Meldende Person:</strong> {report.reporterEmail ? `${report.reporterName ?? ""} (${report.reporterEmail})` : "anonym"}</p>
              <div className="rounded-md border bg-muted/30 p-3 whitespace-pre-wrap break-words">{report.explanation}</div>
            </div>

            <div className="space-y-4 border-t pt-4">
              <div className="flex flex-wrap gap-2">
                {options.map((o) => (
                  <Button key={o.value} type="button" size="sm" variant={status === o.value ? "default" : "outline"} onClick={() => setStatus(o.value)}>
                    {o.label}
                  </Button>
                ))}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="report-decision">Begründung{decided ? " *" : ""}</Label>
                <Textarea id="report-decision" rows={5} value={note} onChange={(e) => setNote(e.target.value)}
                  placeholder="Welche Tatsachen und welche Rechtsgrundlage bzw. Regel führen zur Entscheidung? Der Text geht an die meldende Person und bei einer Sperrung an den Kunden." />
              </div>
              {status === "removed" && (
                <p className="text-sm text-muted-foreground" data-testid="text-removal-effect">
                  {report.funnel
                    ? "„Gesperrt“ nimmt den Funnel offline und verhindert erneutes Veröffentlichen, Duplizieren und Übergeben. Inhalte und Leads bleiben beim Kunden. Der Kunde erhält automatisch die Begründung mit Widerspruchsmöglichkeit."
                    : "Diese Adresse ist keinem bei uns gehosteten Funnel zugeordnet. Sperren ist nur für gehostete Funnels möglich."}
                </p>
              )}
              {status === "rejected" && report.funnel?.blocked && (
                <p className="text-sm text-muted-foreground">„Kein Verstoß“ hebt eine bestehende Sperre auf. Der Kunde kann den Funnel danach selbst wieder veröffentlichen.</p>
              )}
              {decided && report.reporterEmail && (
                <div className="flex items-center gap-2">
                  <Checkbox id="report-notify-reporter" checked={notifyReporter} onCheckedChange={(v) => setNotifyReporter(v === true)} />
                  <Label htmlFor="report-notify-reporter" className="font-normal">Meldende Person über die Entscheidung informieren</Label>
                </div>
              )}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>Abbrechen</Button>
              <Button onClick={() => decide.mutate()} disabled={decide.isPending || (decided && note.trim().length < 20) || (status === "removed" && !report.funnel)} data-testid="button-decide-report">
                {decide.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Speichern
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
