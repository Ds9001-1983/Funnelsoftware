import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { doneForYouHint } from "@shared/seo-links";

/**
 * Hinweis „Lieber machen lassen?“: führt Besucher, die den Funnel nicht selbst
 * bauen wollen, zum Anfrage-System von SUPERBRAND, der Agentur hinter Trichterwerk.
 * Texte aus shared/seo-links.ts, dieselben stehen im Crawler-HTML (seo-html.ts).
 */
export function DoneForYouHint() {
  return (
    <section className="py-16 px-4">
      <div className="container mx-auto max-w-3xl">
        <div className="rounded-2xl border border-primary/20 bg-primary/5 p-6 md:p-10">
          <h2 className="text-2xl md:text-3xl font-bold mb-3">{doneForYouHint.title}</h2>
          <p className="text-lg text-muted-foreground leading-relaxed mb-6">{doneForYouHint.text}</p>
          {/* Bewusst ohne noreferrer: superbrand.marketing soll sehen, dass der Besuch von hier kommt.
              Darf auf sehr schmalen Bildschirmen umbrechen, statt über die Karte hinauszuragen. */}
          <Button
            asChild
            variant="outline"
            size="lg"
            className="gap-2 h-auto py-2.5 px-5 sm:px-8 whitespace-normal text-center"
          >
            <a href={doneForYouHint.url} target="_blank" rel="noopener">
              {doneForYouHint.linkLabel}
              <ArrowUpRight className="h-5 w-5" aria-hidden="true" />
              <span className="sr-only">(öffnet in neuem Tab)</span>
            </a>
          </Button>
        </div>
      </div>
    </section>
  );
}
