import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Loader2, Send, Undo2 } from "lucide-react";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { HANDOVER_VALID_DAYS, type FunnelHandoverStatus, type OutgoingFunnelHandover } from "@shared/funnel-handover";

interface FunnelHandoverDialogProps {
  /** Funnel, der übergeben werden soll; `null` schließt den Dialog. */
  funnel: { id: number; name: string } | null;
  onOpenChange: (open: boolean) => void;
}

const STATUS_LABEL: Record<FunnelHandoverStatus, string> = {
  pending: "Offen",
  accepted: "Angenommen",
  declined: "Abgelehnt",
  revoked: "Zurückgezogen",
  expired: "Abgelaufen",
};

const formatDate = (iso: string) => new Date(iso).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });

/**
 * Übergibt einem anderen Konto eine unabhängige Kopie des Funnels, z. B. wenn
 * eine Agentur einen Funnel für ihren Kunden gebaut hat.
 */
export function FunnelHandoverDialog({ funnel, onOpenChange }: FunnelHandoverDialogProps) {
  const { toast } = useToast();
  const [email, setEmail] = useState("");
  const queryKey = ["/api/funnels", funnel?.id, "handovers"];
  const handovers = useQuery<OutgoingFunnelHandover[]>({
    queryKey,
    queryFn: async () => (await apiRequest("GET", `/api/funnels/${funnel!.id}/handovers`)).json(),
    enabled: !!funnel,
  });

  const send = useMutation({
    mutationFn: async () => (await apiRequest("POST", `/api/funnels/${funnel!.id}/handovers`, { email })).json() as Promise<{ emailSent: boolean }>,
    onSuccess: ({ emailSent }) => {
      toast({
        title: "Übergabe gesendet",
        description: emailSent
          ? `${email} hat eine E-Mail bekommen und kann den Funnel im Dashboard annehmen.`
          : `Die E-Mail konnte nicht verschickt werden. ${email} sieht die Übergabe trotzdem nach der Anmeldung im Dashboard.`,
      });
      setEmail("");
      queryClient.invalidateQueries({ queryKey });
    },
    onError: (error: Error) => toast({ title: "Übergabe nicht möglich", description: error.message, variant: "destructive" }),
  });

  const revoke = useMutation({
    mutationFn: async (id: number) => apiRequest("DELETE", `/api/funnel-handovers/${id}`),
    onSuccess: () => {
      toast({ title: "Übergabe zurückgezogen" });
      queryClient.invalidateQueries({ queryKey });
    },
    onError: (error: Error) => toast({ title: "Zurückziehen nicht möglich", description: error.message, variant: "destructive" }),
  });

  const close = (open: boolean) => {
    if (!open) setEmail("");
    onOpenChange(open);
  };

  return (
    <Dialog open={!!funnel} onOpenChange={close}>
      <DialogContent className="sm:max-w-lg" data-testid="dialog-funnel-handover">
        <DialogHeader>
          <DialogTitle>An Kunden übergeben</DialogTitle>
          <DialogDescription>
            Dein Kunde bekommt eine eigene Kopie von „{funnel?.name}“ in sein Trichterwerk-Konto und kann sie
            bearbeiten und veröffentlichen. Dein Funnel bleibt unverändert bei dir.
          </DialogDescription>
        </DialogHeader>

        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (email.trim()) send.mutate();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="handover-email">E-Mail-Adresse des Kunden</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                id="handover-email"
                type="email"
                autoComplete="off"
                placeholder="kunde@firma.de"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                data-testid="input-handover-email"
              />
              <Button type="submit" disabled={!email.trim() || send.isPending} data-testid="button-send-handover">
                {send.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Send className="h-4 w-4 mr-2" />}
                Übergeben
              </Button>
            </div>
          </div>
          <ul className="text-sm text-muted-foreground space-y-1 list-disc pl-5">
            <li>Der Kunde nimmt die Übergabe nach Anmeldung oder kostenloser Registrierung mit dieser Adresse an.</li>
            <li>Er erhält den Stand zum Zeitpunkt der Annahme, mit eigenen Kopien deiner Bilder.</li>
            <li>Nicht übertragen werden Leads, Statistiken, Integrationen, Domain und Impressums-/Datenschutzlinks.</li>
            <li>Eingebettete Kalender, Videos und Links übernimmt der Kunde so, wie du sie eingerichtet hast.</li>
            <li>Die Übergabe gilt {HANDOVER_VALID_DAYS} Tage und lässt sich bis zur Annahme zurückziehen.</li>
          </ul>
        </form>

        {handovers.data && handovers.data.length > 0 && (
          <div className="space-y-2 border-t pt-4">
            <h3 className="text-sm font-medium">Bisherige Übergaben</h3>
            <ul className="space-y-2" data-testid="list-handovers">
              {handovers.data.map((handover) => (
                <li key={handover.id} className="flex items-center gap-2 text-sm">
                  <span className="min-w-0 flex-1 truncate">{handover.recipientEmail}</span>
                  <span className="text-xs text-muted-foreground shrink-0">{formatDate(handover.createdAt)}</span>
                  <Badge variant={handover.status === "accepted" ? "default" : "secondary"} className="shrink-0">
                    {STATUS_LABEL[handover.status]}
                  </Badge>
                  {handover.status === "pending" && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 shrink-0"
                      onClick={() => revoke.mutate(handover.id)}
                      disabled={revoke.isPending}
                      aria-label={`Übergabe an ${handover.recipientEmail} zurückziehen`}
                    >
                      <Undo2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => close(false)}>Schließen</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
