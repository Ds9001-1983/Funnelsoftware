import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, Copy, Key, Loader2, Plus, Trash2 } from "lucide-react";
import { API_KEY_EXCLUDED_SUMMARY, API_KEY_NAME_MAX, API_KEY_SCOPE_SUMMARY } from "@shared/api-key-scope";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";

interface ApiKeyRow {
  id: number;
  name: string;
  keyPrefix: string;
  lastUsedAt: string | null;
  createdAt: string;
}

/**
 * API-Keys für den Funnel-Bau per Schnittstelle (z. B. durch Claude).
 * Ein Key darf nur Funnels, Kundenbereiche und Mails einrichten, siehe
 * shared/api-key-scope.ts und docs/api.md.
 */
export function ApiKeySettings() {
  const { user } = useAuth();
  const { toast } = useToast();
  const cache = useQueryClient();
  const [name, setName] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const allowed = !!user && (user.isAdmin || user.subscriptionPlan === "enterprise");
  const queryKey = ["api-keys", user?.id];
  const keys = useQuery<ApiKeyRow[]>({
    queryKey,
    enabled: allowed,
    queryFn: async () => (await apiRequest("GET", "/api/api-keys")).json(),
  });
  const create = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/api-keys", { name: name.trim() })).json() as Promise<ApiKeyRow & { key: string }>,
    onSuccess: async (data) => {
      setCreated(data.key);
      setCopied(false);
      setName("");
      await cache.invalidateQueries({ queryKey });
    },
    onError: (error: Error) => toast({ title: "API-Key nicht erstellt", description: error.message, variant: "destructive" }),
  });
  const remove = useMutation({
    mutationFn: async (id: number) => apiRequest("DELETE", `/api/api-keys/${id}`),
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey });
      toast({ title: "API-Key gelöscht", description: "Anfragen mit diesem Key werden ab sofort abgelehnt." });
    },
    onError: (error: Error) => toast({ title: "API-Key nicht gelöscht", description: error.message, variant: "destructive" }),
  });

  if (!allowed) {
    return (
      <Card>
        <CardContent className="p-6 text-center">
          <Key className="h-10 w-10 mx-auto mb-3 text-muted-foreground/50" />
          <h3 className="font-semibold mb-1">API-Zugang</h3>
          <p className="text-sm text-muted-foreground">
            API-Keys sind im Enterprise-Plan verfügbar. Schreib uns, wenn du Funnels per Schnittstelle anlegen möchtest.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {created && (
        <Card className="border-amber-300 bg-amber-50 dark:bg-amber-950/20">
          <CardContent className="p-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="flex-1 space-y-2">
                <p className="font-medium text-sm text-amber-800 dark:text-amber-200">
                  Speichere diesen Key jetzt. Er wird nur einmal angezeigt und gehört nicht in Code-Repositories oder Chats.
                </p>
                <div className="flex gap-2">
                  <Input value={created} readOnly aria-label="Neuer API-Key" className="font-mono text-xs" />
                  <Button variant="outline" size="sm" aria-label="API-Key kopieren" onClick={() => {
                    void navigator.clipboard.writeText(created).then(() => setCopied(true));
                  }}>
                    {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  </Button>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>API-Keys</CardTitle>
          <CardDescription>Für den Funnel-Bau per Schnittstelle, zum Beispiel durch einen KI-Assistenten. Anleitung: docs/api.md im Trichterwerk-Repository.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-lg bg-muted p-3 text-sm space-y-1">
            <p className="font-medium">Ein Key darf:</p>
            <ul className="list-disc pl-5 text-muted-foreground">{API_KEY_SCOPE_SUMMARY.map(item => <li key={item}>{item}</li>)}</ul>
            <p className="text-muted-foreground">{API_KEY_EXCLUDED_SUMMARY}</p>
          </div>
          <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); if (name.trim()) create.mutate(); }}>
            <Input
              placeholder="Name, z. B. Claude Funnel-Bau"
              aria-label="Name des API-Keys"
              value={name}
              maxLength={API_KEY_NAME_MAX}
              onChange={(e) => setName(e.target.value)}
            />
            <Button type="submit" disabled={!name.trim() || create.isPending}>
              <Plus className="h-4 w-4 mr-1" />
              Erstellen
            </Button>
          </form>

          {keys.isPending ? (
            <div className="text-center py-4"><Loader2 className="h-5 w-5 animate-spin mx-auto" /></div>
          ) : keys.isError ? (
            <p role="alert" className="text-sm text-destructive">{keys.error.message}</p>
          ) : !keys.data.length ? (
            <p className="text-sm text-muted-foreground text-center py-4">Noch keine API-Keys erstellt.</p>
          ) : (
            <div className="space-y-2">
              {keys.data.map((key) => (
                <div key={key.id} className="flex items-center justify-between p-3 bg-muted/50 rounded-lg">
                  <div className="min-w-0">
                    <span className="text-sm font-medium">{key.name}</span>
                    <span className="text-xs text-muted-foreground ml-2 font-mono">{key.keyPrefix}</span>
                    <span className="text-xs text-muted-foreground ml-2">
                      {key.lastUsedAt ? `Zuletzt genutzt: ${new Date(key.lastUsedAt).toLocaleDateString("de-DE")}` : "Noch nicht genutzt"}
                    </span>
                  </div>
                  <Button
                    variant="ghost" size="icon" className="h-8 w-8 text-destructive"
                    aria-label={`API-Key ${key.name} löschen`}
                    disabled={remove.isPending}
                    onClick={() => { if (window.confirm(`API-Key „${key.name}“ löschen? Anwendungen mit diesem Key verlieren sofort den Zugriff.`)) remove.mutate(key.id); }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
