import { useEffect } from "react";
import { usePageMeta } from "@/hooks/use-document-title";
import { Badge } from "@/components/ui/badge";
import { Sparkles } from "lucide-react";
import { MarketingHeader } from "@/components/marketing/MarketingHeader";
import { MarketingFooter } from "@/components/marketing/MarketingFooter";
import { MarketingCta } from "@/components/marketing/MarketingCta";
import { changelog, formatChangelogDate } from "@shared/changelog";
import { neuigkeitenPage } from "@shared/seo-links";

/**
 * Öffentliche Neuigkeiten-Seite: zeigt Kunden, was sich zuletzt geändert hat.
 * Inhalt aus shared/changelog.ts; dieselbe Quelle speist die Zeile
 * „Zuletzt aktualisiert am …“ auf der Startseite und das SSR-HTML.
 */
export default function Neuigkeiten() {
  usePageMeta({
    title: neuigkeitenPage.metaTitle,
    description: neuigkeitenPage.metaDescription,
    canonical: neuigkeitenPage.path,
  });

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <div className="min-h-screen bg-background">
      <MarketingHeader />

      <section className="pt-32 pb-12 px-4">
        <div className="container mx-auto max-w-3xl">
          <Badge variant="secondary" className="mb-6">
            <Sparkles className="h-3 w-3 mr-1" />
            Neuigkeiten
          </Badge>
          <h1 className="text-4xl md:text-5xl font-bold tracking-tight mb-6 leading-tight text-balance">
            Was sich bei Trichterwerk getan hat
          </h1>
          <p className="text-lg text-muted-foreground leading-relaxed">
            Wir entwickeln Trichterwerk laufend weiter. Hier steht, was zuletzt für dich
            dazugekommen ist, mit Datum und kurzer Erklärung.
          </p>
        </div>
      </section>

      <section className="pb-20 px-4">
        <div className="container mx-auto max-w-3xl">
          <ol className="relative border-l border-border ml-2 space-y-10" data-testid="changelog-list">
            {changelog.map((entry, idx) => (
              <li key={`${entry.date}-${entry.title}`} className="pl-6 relative">
                <span
                  aria-hidden="true"
                  className={`absolute -left-[7px] top-1.5 h-3 w-3 rounded-full border-2 border-background ${
                    idx === 0 ? "bg-emerald-500" : "bg-primary/60"
                  }`}
                />
                <time dateTime={entry.date} className="text-sm font-medium text-muted-foreground">
                  {formatChangelogDate(entry.date)}
                </time>
                <h2 className="text-xl font-semibold mt-1 mb-2">{entry.title}</h2>
                <p className="text-muted-foreground leading-relaxed">{entry.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <MarketingCta
        title="Selbst ausprobieren"
        text="Starte mit dem dauerhaft kostenlosen Free-Plan und teste 14 Tage alle Pro-Funktionen, ohne Kreditkarte."
      />
      <MarketingFooter />
    </div>
  );
}
