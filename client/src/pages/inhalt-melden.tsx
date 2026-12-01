import { useEffect, useState } from "react";
import { useSearch } from "wouter";
import { CheckCircle2, Flag, Loader2 } from "lucide-react";
import { usePageMeta } from "@/hooks/use-document-title";
import { MarketingHeader } from "@/components/marketing/MarketingHeader";
import { MarketingFooter } from "@/components/marketing/MarketingFooter";
import { CONTACT_EMAIL } from "@/components/marketing/constants";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ANONYMOUS_ALLOWED, CONTENT_REPORT_CATEGORIES } from "@shared/content-report";

/**
 * Öffentlicher Meldeweg für rechtswidrige Inhalte in Kunden-Funnels
 * (Art. 16 DSA). Funktioniert ohne Konto; ?url= füllt die Adresse vor.
 */
export default function InhaltMelden() {
  usePageMeta({
    title: "Rechtswidrige Inhalte melden",
    description: "Melde einen Inhalt in einem mit Trichterwerk veröffentlichten Funnel, den du für rechtswidrig hältst. Wir prüfen jede Meldung und antworten per E-Mail.",
    canonical: "/inhalt-melden",
  });
  const search = useSearch();
  const [url, setUrl] = useState("");
  const [category, setCategory] = useState("");
  const [explanation, setExplanation] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [goodFaith, setGoodFaith] = useState(false);
  const [website, setWebsite] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [reference, setReference] = useState<string | null>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
    const prefill = new URLSearchParams(search).get("url");
    if (prefill && /^https?:\/\//i.test(prefill)) setUrl(prefill.slice(0, 2000));
  }, [search]);

  const anonymousAllowed = ANONYMOUS_ALLOWED.has(category);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSending(true);
    try {
      const res = await fetch("/api/public/content-reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ url, category, explanation, name, email, goodFaith, ...(website ? { website } : {}) }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body.error || "Die Meldung konnte nicht gesendet werden. Bitte versuche es erneut.");
        return;
      }
      setReference(body.reference);
    } catch {
      setError(`Die Meldung konnte nicht gesendet werden. Du erreichst uns auch per E-Mail an ${CONTACT_EMAIL}.`);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <MarketingHeader />
      <section className="pt-32 pb-20 px-4">
        <div className="container mx-auto max-w-2xl">
          <Badge variant="secondary" className="mb-6">
            <Flag className="h-3 w-3 mr-1" />
            Meldeweg
          </Badge>
          <h1 className="text-4xl font-bold tracking-tight mb-4 text-balance">Rechtswidrige Inhalte melden</h1>
          <div className="space-y-3 text-muted-foreground leading-relaxed mb-8">
            <p>
              Trichterwerk stellt Funnels und Landingpages seiner Kunden bereit. Wenn du einen dort veröffentlichten
              Inhalt für rechtswidrig hältst, melde ihn hier. Ein Konto brauchst du dafür nicht.
            </p>
            <p>
              <strong className="text-foreground">So geht es weiter:</strong> Du erhältst eine Eingangsbestätigung mit
              Aktenzeichen. Ein Mensch prüft die Meldung zeitnah, sorgfältig und ohne automatisierte Entscheidung. Über
              das Ergebnis informieren wir dich per E-Mail. Sperren wir einen Inhalt, erhält der betroffene Kunde eine
              Begründung und kann widersprechen.
            </p>
            <p>
              Kontaktstelle für Behörden und Nutzer (Art. 11 und 12 DSA):{" "}
              <a className="underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>, auf Deutsch oder Englisch.
            </p>
          </div>

          {reference ? (
            <Card className="border-primary/40 bg-primary/5" data-testid="content-report-success">
              <CardContent className="p-6 space-y-2">
                <div className="flex items-center gap-2 font-semibold">
                  <CheckCircle2 className="h-5 w-5 text-primary" />
                  Danke, deine Meldung ist eingegangen.
                </div>
                <p className="text-muted-foreground">
                  Aktenzeichen: <strong className="text-foreground" data-testid="content-report-reference">{reference}</strong>.
                  {email ? " Eine Bestätigung haben wir dir per E-Mail geschickt." : " Ohne E-Mail-Adresse können wir dir das Ergebnis leider nicht mitteilen."}
                </p>
              </CardContent>
            </Card>
          ) : (
            <form onSubmit={submit} className="space-y-5" noValidate>
              <div className="space-y-1.5">
                <Label htmlFor="report-url">Adresse (URL) des Inhalts *</Label>
                <Input id="report-url" type="url" inputMode="url" placeholder="https://trichterwerk.de/f/…" value={url} onChange={(e) => setUrl(e.target.value)} required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="report-category">Worum geht es? *</Label>
                <Select value={category} onValueChange={setCategory}>
                  <SelectTrigger id="report-category" aria-label="Kategorie">
                    <SelectValue placeholder="Kategorie wählen" />
                  </SelectTrigger>
                  <SelectContent>
                    {CONTENT_REPORT_CATEGORIES.map((c) => (
                      <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="report-explanation">Warum ist der Inhalt aus deiner Sicht rechtswidrig? *</Label>
                <Textarea
                  id="report-explanation"
                  rows={6}
                  placeholder="Beschreibe möglichst genau, welcher Teil betroffen ist und gegen welche Rechte oder Gesetze er verstößt."
                  value={explanation}
                  onChange={(e) => setExplanation(e.target.value)}
                  maxLength={5000}
                  required
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="report-name">Dein Name{anonymousAllowed ? " (freiwillig)" : " *"}</Label>
                  <Input id="report-name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="report-email">Deine E-Mail-Adresse{anonymousAllowed ? " (freiwillig)" : " *"}</Label>
                  <Input id="report-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
                </div>
              </div>
              {/* Honigtopf: für Menschen unsichtbar, Bots füllen ihn aus. */}
              <div className="hidden" aria-hidden="true">
                <label htmlFor="report-website">Website</label>
                <input id="report-website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
              </div>
              <div className="flex items-start gap-3">
                <Checkbox id="report-good-faith" checked={goodFaith} onCheckedChange={(v) => setGoodFaith(v === true)} className="mt-0.5" />
                <Label htmlFor="report-good-faith" className="font-normal leading-relaxed">
                  Ich bin in gutem Glauben davon überzeugt, dass die Angaben in dieser Meldung richtig und vollständig sind. *
                </Label>
              </div>
              <p className="text-xs text-muted-foreground">
                Wir verarbeiten deine Angaben, um die Meldung zu prüfen und dir zu antworten (Art. 6 Abs. 1 lit. c und f
                DSGVO). Name und E-Mail-Adresse geben wir an den betroffenen Kunden nur weiter, wenn du einwilligst oder wir gesetzlich dazu verpflichtet sind. Entschiedene Meldungen
                löschen wir nach 12 Monaten. Mehr in der <a className="underline" href="/datenschutz#inhaltsmeldungen">Datenschutzerklärung</a>.
              </p>
              {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
              <Button type="submit" disabled={sending} data-testid="button-submit-content-report">
                {sending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Meldung senden
              </Button>
            </form>
          )}
        </div>
      </section>
      <MarketingFooter />
    </div>
  );
}
