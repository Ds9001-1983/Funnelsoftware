import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Check, Gift, Loader2, X } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { IncomingFunnelHandover } from "@shared/funnel-handover";

const INCOMING_KEY = ["/api/funnel-handovers/incoming"];

/**
 * Zeigt offene Funnel-Übergaben an die bestätigte Adresse des Kontos.
 * Rendert nichts, wenn keine offen sind (oder die Adresse unbestätigt ist).
 */
export function IncomingFunnelHandovers() {
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const incoming = useQuery<IncomingFunnelHandover[]>({
    queryKey: INCOMING_KEY,
    queryFn: async () => {
      const res = await fetch("/api/funnel-handovers/incoming", { credentials: "include" });
      // Unbestätigte Adresse oder fehlende Anmeldung: einfach nichts anzeigen.
      if (!res.ok) return [];
      return res.json();
    },
  });

  const accept = useMutation({
    mutationFn: async (id: number) => (await apiRequest("POST", `/api/funnel-handovers/${id}/accept`)).json() as Promise<{ funnelId: number }>,
    onSuccess: ({ funnelId }) => {
      queryClient.invalidateQueries({ queryKey: INCOMING_KEY });
      queryClient.invalidateQueries({ queryKey: ["/api/funnels"] });
      toast({ title: "Funnel übernommen", description: "Er liegt jetzt als Entwurf in deinem Konto. Prüfe Kalender, Videos und Links, bevor du ihn veröffentlichst." });
      navigate(`/funnels/${funnelId}`);
    },
    onError: (error: Error) => {
      queryClient.invalidateQueries({ queryKey: INCOMING_KEY });
      toast({ title: "Übernahme nicht möglich", description: error.message, variant: "destructive" });
    },
  });

  const decline = useMutation({
    mutationFn: async (id: number) => apiRequest("POST", `/api/funnel-handovers/${id}/decline`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: INCOMING_KEY });
      toast({ title: "Übergabe abgelehnt" });
    },
    onError: (error: Error) => toast({ title: "Ablehnen nicht möglich", description: error.message, variant: "destructive" }),
  });

  if (!incoming.data?.length) return null;
  const busy = accept.isPending || decline.isPending;

  return (
    <div className="space-y-3" data-testid="incoming-handovers">
      {incoming.data.map((handover) => (
        <Card key={handover.id} className="border-primary/40 bg-primary/5">
          <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <Gift className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-medium break-words">
                  {handover.senderName} möchte dir den Funnel „{handover.funnelName}“ übergeben
                </p>
                <p className="text-sm text-muted-foreground break-words">
                  Von {handover.senderEmail}. Du erhältst eine eigene Kopie als Entwurf, ohne Leads und Integrationen.
                  Eingebettete Kalender, Videos und Links prüfst du vor dem Veröffentlichen.
                  Gültig bis {new Date(handover.expiresAt).toLocaleDateString("de-DE")}.
                </p>
              </div>
            </div>
            <div className="flex shrink-0 gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => decline.mutate(handover.id)}
                disabled={busy}
                data-testid={`button-decline-handover-${handover.id}`}
              >
                <X className="h-4 w-4 mr-1" />
                Ablehnen
              </Button>
              <Button
                size="sm"
                onClick={() => accept.mutate(handover.id)}
                disabled={busy}
                data-testid={`button-accept-handover-${handover.id}`}
              >
                {accept.isPending && accept.variables === handover.id
                  ? <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                  : <Check className="h-4 w-4 mr-1" />}
                Annehmen
              </Button>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
