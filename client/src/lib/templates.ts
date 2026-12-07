import type { FunnelPage, Theme } from "@shared/schema";
import { quizTemplateElement } from "@shared/quiz-template";

// Client-side template type (uses string IDs since these are local, not from DB)
export interface ClientTemplate {
  id: string;
  /** URL-Slug für die öffentliche Galerie (/vorlagen/:slug) — muss dem Eintrag
   *  in shared/template-meta.ts entsprechen (Konsistenz-Test in templates.test.ts). */
  slug: string;
  name: string;
  description: string;
  category: "leads" | "sales" | "recruiting" | "webinar" | "quiz" | "survey";
  thumbnail: string;
  pages: FunnelPage[];
  theme: Theme;
  /** Wenn true, in der Auswahl ausgeblendet (z. B. WIP-Feature). Definition bleibt erhalten. */
  hidden?: boolean;
}

// Also export as FunnelTemplate for backward compatibility
export type FunnelTemplate = ClientTemplate;

export const defaultTemplates: ClientTemplate[] = [
  // ============ TERMINE GENERIEREN ============
  {
    id: "template-termin",
    slug: "termin-buchen",
    name: "Termin buchen",
    description: "Präsentiere dein Angebot, filtere qualifizierte Anfragen und ermögliche direkte Terminbuchungen",
    category: "leads",
    thumbnail: "/templates/termin.webp",
    pages: [
      {
        id: "page-1",
        type: "welcome",
        title: "Bereit für dein kostenloses Strategiegespräch?",
        subtitle: "In 30 Minuten zeigen wir dir, wie du deine Ziele erreichst",
        elements: [
          { id: "el-hero", type: "image", imageUrl: "/templates/heroes/termin-buchen.webp", imageAlt: "Beraterin im Videocall am Schreibtisch" },
          { id: "el-1", type: "list", listStyle: "check", listItems: [
            { id: "li-1", text: "Individuelle Analyse deiner Situation" },
            { id: "li-2", text: "Konkrete Handlungsempfehlungen" },
            { id: "li-3", text: "100% kostenlos und unverbindlich" },
          ]},
        ],
        buttonText: "Termin sichern",
        backgroundColor: "#F5F3FF",
      },
      {
        id: "page-2",
        type: "question",
        title: "Was beschreibt deine Situation am besten?",
        elements: [
          { id: "el-1", type: "radio", options: [
            "Ich starte gerade erst",
            "Ich möchte wachsen",
            "Ich möchte skalieren",
            "Ich suche neue Strategien"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-3",
        type: "question",
        title: "Was ist dein monatliches Budget?",
        elements: [
          { id: "el-1", type: "radio", options: [
            "Unter 1.000€",
            "1.000€ - 5.000€",
            "5.000€ - 10.000€",
            "Über 10.000€"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-4",
        type: "calendar",
        title: "Wähle deinen Wunschtermin",
        subtitle: "Alle Zeiten in deiner lokalen Zeitzone",
        elements: [],
        buttonText: "Termin bestätigen",
      },
      {
        id: "page-5",
        type: "contact",
        title: "Fast geschafft!",
        subtitle: "Trage deine Kontaktdaten ein",
        elements: [
          { id: "el-1", type: "input", placeholder: "Dein Vorname", required: true },
          { id: "el-2", type: "input", placeholder: "Dein Nachname", required: true },
          { id: "el-3", type: "input", placeholder: "Deine E-Mail", required: true },
          { id: "el-4", type: "input", placeholder: "Deine Telefonnummer", required: true },
          { id: "el-5", type: "input", placeholder: "Dein Unternehmen" },
        ],
        buttonText: "Termin buchen",
      },
      {
        id: "page-6",
        type: "thankyou",
        title: "Dein Termin ist gebucht!",
        subtitle: "Du erhältst in Kürze eine Bestätigung per E-Mail mit allen Details",
        elements: [
          { id: "el-1", type: "text", content: "Wir freuen uns auf das Gespräch mit dir!" },
        ],
        showConfetti: true,
      },
    ],
    theme: {
      primaryColor: "#7C3AED",
      backgroundColor: "#ffffff",
      textColor: "#1a1a1a",
      fontFamily: "Inter",
    },
  },
  {
    id: "template-vsl-demo",
    slug: "vsl",
    name: "VSL Demo",
    description: "Nutze überzeugende Videos um Conversions zu steigern",
    category: "sales",
    thumbnail: "/templates/vsl.webp",
    pages: [
      {
        id: "page-1",
        type: "welcome",
        title: "Entdecke das Geheimnis erfolgreicher Unternehmer",
        subtitle: "Schau dir jetzt das kurze Video an",
        elements: [
          { id: "el-hero", type: "image", imageUrl: "/templates/heroes/vsl.webp", imageAlt: "Unternehmer im Videostudio" },
          { id: "el-1", type: "video", videoUrl: "", videoType: "youtube" },
        ],
        buttonText: "Video ansehen",
        backgroundColor: "#1F2937",
      },
      {
        id: "page-2",
        type: "question",
        title: "Wie hat dir das Video gefallen?",
        elements: [
          { id: "el-1", type: "radio", options: [
            "Sehr interessant, ich will mehr erfahren",
            "Gut, aber ich habe noch Fragen",
            "Ich brauche mehr Informationen"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-3",
        type: "question",
        title: "Wo stehst du gerade?",
        elements: [
          { id: "el-1", type: "radio", options: [
            "Ich bin Anfänger",
            "Ich habe erste Erfahrungen",
            "Ich bin fortgeschritten",
            "Ich bin Experte"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-4",
        type: "contact",
        title: "Sichere dir jetzt den Zugang",
        subtitle: "Erhalte sofortigen Zugriff auf alle Inhalte",
        elements: [
          { id: "el-1", type: "input", placeholder: "Dein Vorname", required: true },
          { id: "el-2", type: "input", placeholder: "Deine E-Mail", required: true },
        ],
        buttonText: "Jetzt freischalten",
      },
      {
        id: "page-5",
        type: "thankyou",
        title: "Willkommen an Bord!",
        subtitle: "Check deine E-Mails für den Zugangslink",
        elements: [],
        showConfetti: true,
      },
    ],
    theme: {
      primaryColor: "#EF4444",
      backgroundColor: "#1F2937",
      textColor: "#ffffff",
      fontFamily: "Inter",
    },
  },
  {
    id: "template-recruiting",
    slug: "recruiting",
    name: "Recruiting Experience",
    description: "Präsentiere deine Unternehmenskultur und vereinfache den Bewerbungsprozess",
    category: "recruiting",
    thumbnail: "/templates/recruiting.webp",
    pages: [
      {
        id: "page-1",
        type: "welcome",
        title: "Erlebe Arbeit in einem völlig neuen Gefühl",
        subtitle: "Werde Teil eines Teams, das Großes bewegt",
        elements: [
          { id: "el-hero", type: "image", imageUrl: "/templates/heroes/recruiting.webp", imageAlt: "Team lacht gemeinsam im Büro" },
          { id: "el-1", type: "list", listStyle: "check", listItems: [
            { id: "li-1", text: "Flexible Arbeitszeiten" },
            { id: "li-2", text: "Remote Work möglich" },
            { id: "li-3", text: "Attraktives Gehalt + Benefits" },
            { id: "li-4", text: "Persönliche Weiterentwicklung" },
          ]},
        ],
        buttonText: "Jetzt bewerben",
        backgroundColor: "#ECFDF5",
      },
      {
        id: "page-2",
        type: "question",
        title: "In welchem Bereich möchtest du arbeiten?",
        elements: [
          { id: "el-1", type: "radio", options: [
            "Marketing & Vertrieb",
            "Entwicklung & IT",
            "Design & Kreativ",
            "Operations & Support",
            "Management & Führung"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-3",
        type: "question",
        title: "Wie viel Berufserfahrung hast du?",
        elements: [
          { id: "el-1", type: "radio", options: [
            "Berufseinsteiger / Student",
            "1-3 Jahre",
            "3-5 Jahre",
            "5-10 Jahre",
            "Mehr als 10 Jahre"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-4",
        type: "question",
        title: "Was ist dir bei einem Arbeitgeber am wichtigsten?",
        elements: [
          { id: "el-1", type: "radio", options: [
            "Work-Life-Balance",
            "Karrieremöglichkeiten",
            "Gehalt & Benefits",
            "Teamkultur",
            "Sinnvolle Aufgaben"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-5",
        type: "contact",
        title: "Erzähl uns von dir",
        subtitle: "Wir melden uns innerhalb von 48 Stunden",
        elements: [
          { id: "el-1", type: "input", placeholder: "Dein Vorname", required: true },
          { id: "el-2", type: "input", placeholder: "Dein Nachname", required: true },
          { id: "el-3", type: "input", placeholder: "Deine E-Mail", required: true },
          { id: "el-4", type: "input", placeholder: "Deine Telefonnummer", required: true },
          { id: "el-5", type: "input", placeholder: "Link zu LinkedIn/Xing (optional)" },
          { id: "el-6", type: "textarea", placeholder: "Warum möchtest du bei uns arbeiten?" },
        ],
        buttonText: "Bewerbung absenden",
      },
      {
        id: "page-6",
        type: "thankyou",
        title: "Danke für deine Bewerbung!",
        subtitle: "Wir haben deine Unterlagen erhalten und melden uns in Kürze bei dir",
        elements: [
          { id: "el-1", type: "text", content: "In der Zwischenzeit kannst du uns auf LinkedIn folgen." },
        ],
        showConfetti: true,
      },
    ],
    theme: {
      primaryColor: "#059669",
      backgroundColor: "#ffffff",
      textColor: "#1a1a1a",
      fontFamily: "Inter",
    },
  },
  {
    id: "template-express-bewerbung",
    slug: "express-bewerbung",
    name: "Express-Bewerbung",
    description: "Mobile Schnell-Bewerbung ohne Lebenslauf — 3 Fragen, Kontakt, fertig",
    category: "recruiting",
    thumbnail: "/templates/express-bewerbung.webp",
    pages: [
      {
        id: "page-1",
        type: "welcome",
        title: "In 2 Minuten bewerben — ohne Lebenslauf, ohne Anschreiben",
        subtitle: "Beantworte 3 kurze Fragen. Wir melden uns innerhalb von 24 Stunden.",
        elements: [
          { id: "el-hero", type: "image", imageUrl: "/templates/heroes/express-bewerbung.webp", imageAlt: "Junger Mann bewirbt sich per Smartphone" },
          { id: "el-1", type: "list", listStyle: "check", listItems: [
            { id: "li-1", text: "Keine Unterlagen nötig — dein Handy reicht" },
            { id: "li-2", text: "Antwort garantiert innerhalb von 24 Stunden" },
            { id: "li-3", text: "Direkter Kontakt mit unserem Recruiting-Team" },
          ]},
        ],
        buttonText: "Jetzt bewerben",
        backgroundColor: "#FFFBEB",
      },
      {
        id: "page-2",
        type: "question",
        title: "Welche Erfahrung bringst du mit?",
        elements: [
          { id: "el-1", type: "radio", options: [
            "Ausgelernt mit Berufserfahrung",
            "Erste Erfahrung (1–3 Jahre)",
            "Quereinsteiger:in mit Motivation",
            "Noch in der Ausbildung"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-3",
        type: "question",
        title: "Wann könntest du bei uns anfangen?",
        elements: [
          { id: "el-1", type: "radio", options: [
            "Sofort",
            "In 1–3 Monaten",
            "In 3–6 Monaten",
            "Ich schaue mich erst einmal um"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-4",
        type: "question",
        title: "Was ist dir im neuen Job wichtig?",
        subtitle: "Mehrfachauswahl möglich",
        elements: [
          { id: "el-1", type: "checkbox", label: "Faires Gehalt" },
          { id: "el-2", type: "checkbox", label: "Geregelte Arbeitszeiten" },
          { id: "el-3", type: "checkbox", label: "Ein Team, das zusammenhält" },
          { id: "el-4", type: "checkbox", label: "Weiterbildung & Aufstieg" },
          { id: "el-5", type: "checkbox", label: "Kurzer Arbeitsweg" },
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-5",
        type: "contact",
        title: "Fast geschafft! Wie erreichen wir dich?",
        subtitle: "Kein Lebenslauf nötig — wir rufen dich einfach an",
        elements: [
          { id: "el-1", type: "input", placeholder: "Dein Vorname", required: true },
          { id: "el-2", type: "input", placeholder: "Dein Nachname", required: true },
          { id: "el-3", type: "input", placeholder: "Deine Telefonnummer", required: true },
          { id: "el-4", type: "input", placeholder: "Deine E-Mail", required: true },
        ],
        buttonText: "Bewerbung absenden",
      },
      {
        id: "page-6",
        type: "thankyou",
        title: "Deine Bewerbung ist da!",
        subtitle: "Wir melden uns innerhalb von 24 Stunden telefonisch oder per E-Mail.",
        elements: [
          { id: "el-1", type: "text", content: "Tipp: Speichere dir unsere Nummer ein, damit du unseren Anruf nicht verpasst." },
        ],
        showConfetti: true,
      },
    ],
    theme: {
      primaryColor: "#F59E0B",
      backgroundColor: "#ffffff",
      textColor: "#1a1a1a",
      fontFamily: "Inter",
    },
  },
  {
    id: "template-pflege-recruiting",
    slug: "pflege-recruiting",
    name: "Pflege-Recruiting",
    description: "Gewinne Pflegekräfte mit Dienstplansicherheit, fairer Bezahlung und einem echten Team-Einblick",
    category: "recruiting",
    thumbnail: "/templates/pflege-recruiting.webp",
    pages: [
      {
        id: "page-1",
        type: "welcome",
        title: "Pflege mit Dienstplan, auf den du dich verlassen kannst",
        subtitle: "Werde Teil unseres Teams — wertschätzend, fair bezahlt, wohnortnah",
        elements: [
          { id: "el-hero", type: "image", imageUrl: "/templates/heroes/pflege-recruiting.webp", imageAlt: "Pflegekraft lächelt im Krankenhausflur" },
          { id: "el-1", type: "video", videoUrl: "", videoType: "youtube" },
          { id: "el-2", type: "list", listStyle: "check", listItems: [
            { id: "li-1", text: "Verlässliche Dienstpläne — Wunschfrei zählt" },
            { id: "li-2", text: "Übertarifliche Bezahlung plus Zuschläge" },
            { id: "li-3", text: "Feste Touren bzw. feste Wohnbereiche" },
            { id: "li-4", text: "Kein Einspringen aus dem Frei" },
          ]},
        ],
        buttonText: "Jetzt Team kennenlernen",
        backgroundColor: "#FFF1F2",
      },
      {
        id: "page-2",
        type: "question",
        title: "Welche Qualifikation bringst du mit?",
        elements: [
          { id: "el-1", type: "radio", options: [
            "Examinierte Pflegefachkraft (3-jährig)",
            "Pflegehelfer:in (1-jährig)",
            "Pflegeassistenz / Erfahrung ohne Ausbildung",
            "Ich möchte in die Pflege quereinsteigen"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-3",
        type: "question",
        title: "In welchem Bereich möchtest du arbeiten?",
        elements: [
          { id: "el-1", type: "radio", options: [
            "Stationäre Pflege",
            "Ambulante Pflege",
            "Tagespflege",
            "Intensivpflege / Beatmung",
            "Ich bin flexibel"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-4",
        type: "question",
        title: "Wann und in welchem Umfang kannst du starten?",
        elements: [
          { id: "el-1", type: "radio", options: [
            "Sofort — Vollzeit",
            "Sofort — Teilzeit",
            "Ich habe noch Kündigungsfrist (1–3 Monate)",
            "Ich orientiere mich erst einmal"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-5",
        type: "contact",
        title: "Lern uns unverbindlich kennen",
        subtitle: "Wir melden uns für ein kurzes Kennenlern-Telefonat — 15 Minuten, ohne Bewerbungsdruck",
        elements: [
          { id: "el-1", type: "input", placeholder: "Dein Vorname", required: true },
          { id: "el-2", type: "input", placeholder: "Deine Telefonnummer", required: true },
          { id: "el-3", type: "input", placeholder: "Deine E-Mail", required: true },
          { id: "el-4", type: "input", placeholder: "Deine PLZ oder dein Wohnort", required: true },
        ],
        buttonText: "Kennenlern-Gespräch anfordern",
      },
      {
        id: "page-6",
        type: "thankyou",
        title: "Danke — wir freuen uns auf dich!",
        subtitle: "Unsere Pflegedienstleitung meldet sich innerhalb von 24 Stunden bei dir.",
        elements: [
          { id: "el-1", type: "text", content: "Alles bleibt vertraulich — dein aktueller Arbeitgeber erfährt nichts von deiner Anfrage." },
        ],
        showConfetti: true,
      },
    ],
    theme: {
      primaryColor: "#E11D48",
      backgroundColor: "#ffffff",
      textColor: "#1a1a1a",
      fontFamily: "Inter",
    },
  },
  {
    id: "template-handwerk-recruiting",
    slug: "handwerk-recruiting",
    name: "Handwerk-Recruiting",
    description: "Monteure und Gesellen gewinnen — mit Gehalt, Region und 60-Sekunden-Bewerbung statt Bewerbungsmappe",
    category: "recruiting",
    thumbnail: "/templates/handwerk-recruiting.webp",
    pages: [
      {
        id: "page-1",
        type: "welcome",
        title: "Dein Handwerk. Faires Geld. Feierabend, wenn Feierabend ist.",
        subtitle: "Anlagenmechaniker SHK und Elektroniker (m/w/d) gesucht — unbefristet, übertariflich, in deiner Region",
        elements: [
          { id: "el-hero", type: "image", imageUrl: "/templates/heroes/handwerk-recruiting.webp", imageAlt: "Handwerker mit Werkzeuggürtel in der Werkstatt" },
          { id: "el-1", type: "list", listStyle: "check", listItems: [
            { id: "li-1", text: "Übertarifliches Gehalt + Auslöse" },
            { id: "li-2", text: "Baustellen in der Region — abends zu Hause" },
            { id: "li-3", text: "Moderne Ausstattung, digitales Aufmaß" },
            { id: "li-4", text: "Unbefristeter Vertrag ab Tag 1" },
          ]},
        ],
        buttonText: "In 60 Sekunden bewerben",
        backgroundColor: "#FFF7ED",
      },
      {
        id: "page-2",
        type: "question",
        title: "Was ist dein Fachgebiet?",
        elements: [
          { id: "el-1", type: "radio", options: [
            "Anlagenmechaniker SHK",
            "Elektroniker / Elektriker",
            "Kälte- und Klimatechnik",
            "Helfer mit Baustellenerfahrung",
            "Anderes Gewerk"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-3",
        type: "question",
        title: "Welche Qualifikation bringst du mit?",
        elements: [
          { id: "el-1", type: "radio", options: [
            "Meister / Techniker",
            "Geselle mit mehrjähriger Erfahrung",
            "Geselle, frisch ausgelernt",
            "Quereinsteiger mit Praxiserfahrung"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-4",
        type: "question",
        title: "Hast du einen Führerschein?",
        elements: [
          { id: "el-1", type: "radio", options: [
            "Ja, Klasse B",
            "Ja, B + Anhänger (BE)",
            "Nein, aber in Planung",
            "Nein"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-5",
        type: "question",
        title: "Was ist deine Gehaltsvorstellung?",
        subtitle: "Brutto pro Monat — hilft uns, dir ein faires Angebot zu machen",
        elements: [
          { id: "el-1", type: "radio", options: [
            "Unter 3.000 €",
            "3.000 – 3.500 €",
            "3.500 – 4.000 €",
            "Über 4.000 €",
            "Sag ich lieber im Gespräch"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-6",
        type: "contact",
        title: "Fast geschafft — wie erreichen wir dich?",
        subtitle: "Kein Anschreiben, kein Lebenslauf — erst mal nur kurz telefonieren",
        elements: [
          { id: "el-1", type: "input", placeholder: "Dein Vorname", required: true },
          { id: "el-2", type: "input", placeholder: "Deine Telefonnummer", required: true },
          { id: "el-3", type: "input", placeholder: "Deine E-Mail" },
          { id: "el-4", type: "input", placeholder: "Deine PLZ / Region", required: true },
        ],
        buttonText: "Kurzbewerbung abschicken",
      },
      {
        id: "page-7",
        type: "thankyou",
        title: "Sauber! Deine Kurzbewerbung ist raus.",
        subtitle: "Wir melden uns persönlich innerhalb von 24 Stunden — versprochen.",
        elements: [
          { id: "el-1", type: "text", content: "Bis gleich am Telefon — und keine Sorge: Alles bleibt unter uns." },
        ],
        showConfetti: true,
      },
    ],
    theme: {
      primaryColor: "#EA580C",
      backgroundColor: "#ffffff",
      textColor: "#1a1a1a",
      fontFamily: "Inter",
    },
  },
  {
    id: "template-leadmagnet",
    slug: "lead-magnet",
    name: "Lead Magnet",
    description: "Präsentiere deinen Lead Magnet und konvertiere Besucher zu qualifizierten Leads",
    category: "leads",
    thumbnail: "/templates/leadmagnet.webp",
    pages: [
      {
        id: "page-1",
        type: "welcome",
        title: "Erhalte kostenlosen Zugang zu unserem exklusiven Agentur-Bundle!",
        subtitle: "Bewährte Vorlagen, Checklisten und Strategien für dein Wachstum",
        elements: [
          { id: "el-hero", type: "image", imageUrl: "/templates/heroes/lead-magnet.webp", imageAlt: "Auswertung auf einem Tablet neben einer Tasse Kaffee" },
          { id: "el-1", type: "list", listStyle: "check", listItems: [
            { id: "li-1", text: "10+ bewährte Vorlagen" },
            { id: "li-2", text: "Schritt-für-Schritt Anleitungen" },
            { id: "li-3", text: "Bonus: Exklusive Video-Tutorials" },
          ]},
        ],
        buttonText: "Jetzt kostenlos herunterladen",
        backgroundColor: "#EFF6FF",
      },
      {
        id: "page-2",
        type: "question",
        title: "Was trifft auf dich zu?",
        elements: [
          { id: "el-1", type: "radio", options: [
            "Ich bin Freelancer",
            "Ich habe eine kleine Agentur (1-5 MA)",
            "Ich habe eine mittlere Agentur (6-20 MA)",
            "Ich habe eine große Agentur (20+ MA)"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-3",
        type: "question",
        title: "Was ist deine größte Herausforderung?",
        elements: [
          { id: "el-1", type: "radio", options: [
            "Kundengewinnung",
            "Projektmanagement",
            "Team-Aufbau",
            "Skalierung",
            "Preisgestaltung"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-4",
        type: "contact",
        title: "Wohin dürfen wir das Bundle senden?",
        elements: [
          { id: "el-1", type: "input", placeholder: "Dein Vorname", required: true },
          { id: "el-2", type: "input", placeholder: "Deine E-Mail", required: true },
        ],
        buttonText: "Jetzt herunterladen",
      },
      {
        id: "page-5",
        type: "thankyou",
        title: "Check deine E-Mails!",
        subtitle: "Das Bundle ist auf dem Weg zu dir. Schau auch im Spam-Ordner nach.",
        elements: [],
        showConfetti: true,
      },
    ],
    theme: {
      primaryColor: "#2563EB",
      backgroundColor: "#ffffff",
      textColor: "#1a1a1a",
      fontFamily: "Inter",
    },
  },
  {
    id: "template-masterclass",
    slug: "masterclass",
    name: "Live Masterclass",
    description: "Sammle Anmeldungen für dein Webinar oder deine Masterclass",
    category: "webinar",
    thumbnail: "/templates/masterclass.webp",
    pages: [
      {
        id: "page-1",
        type: "welcome",
        title: "Kostenlose Live Masterclass",
        subtitle: "Lerne in 60 Minuten, wie du dein Business auf das nächste Level bringst",
        elements: [
          { id: "el-hero", type: "image", imageUrl: "/templates/heroes/masterclass.webp", imageAlt: "Präsentatorin im Studio-Setup" },
          { id: "el-1", type: "timer", timerStyle: "countdown", timerShowDays: true },
          { id: "el-2", type: "list", listStyle: "check", listItems: [
            { id: "li-1", text: "Live Q&A Session" },
            { id: "li-2", text: "Exklusive Strategien" },
            { id: "li-3", text: "Bonus-Material für alle Teilnehmer" },
          ]},
        ],
        buttonText: "Jetzt Platz sichern",
        backgroundColor: "#F5F3FF",
      },
      {
        id: "page-2",
        type: "question",
        title: "Wie weit bist du mit deinem Business?",
        elements: [
          { id: "el-1", type: "radio", options: [
            "Ich starte gerade erst",
            "Ich mache erste Umsätze",
            "Ich bin etabliert und will wachsen",
            "Ich will skalieren"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-3",
        type: "contact",
        title: "Sichere dir deinen Platz",
        subtitle: "Die Plätze sind begrenzt",
        elements: [
          { id: "el-1", type: "input", placeholder: "Dein Vorname", required: true },
          { id: "el-2", type: "input", placeholder: "Deine E-Mail", required: true },
          { id: "el-3", type: "input", placeholder: "Deine Telefonnummer (für SMS-Reminder)" },
        ],
        buttonText: "Platz reservieren",
      },
      {
        id: "page-4",
        type: "thankyou",
        title: "Du bist dabei!",
        subtitle: "Check deine E-Mails für den Zugangslink und trage dir den Termin im Kalender ein",
        elements: [
          { id: "el-1", type: "text", content: "Wir sehen uns bei der Masterclass!" },
        ],
        showConfetti: true,
      },
    ],
    theme: {
      primaryColor: "#7C3AED",
      backgroundColor: "#ffffff",
      textColor: "#1a1a1a",
      fontFamily: "Inter",
    },
  },
  {
    id: "template-immobilien",
    slug: "immobilien-bewertung",
    name: "Immobilien Bewertung",
    description: "Generiere qualifizierte Immobilien-Leads mit einer kostenlosen Bewertung",
    category: "leads",
    thumbnail: "/templates/immobilien.webp",
    pages: [
      {
        id: "page-1",
        type: "welcome",
        title: "Was ist Ihre Immobilie wert?",
        subtitle: "Kostenlose Bewertung in nur 2 Minuten",
        elements: [
          { id: "el-hero", type: "image", imageUrl: "/templates/heroes/immobilien-bewertung.webp", imageAlt: "Modernes Einfamilienhaus in der Abendsonne" },
          { id: "el-1", type: "list", listStyle: "check", listItems: [
            { id: "li-1", text: "Professionelle Marktanalyse" },
            { id: "li-2", text: "Aktuelle Vergleichspreise" },
            { id: "li-3", text: "100% kostenlos & unverbindlich" },
          ]},
        ],
        buttonText: "Bewertung starten",
        backgroundColor: "#F0FDFA",
      },
      {
        id: "page-2",
        type: "question",
        title: "Um welche Art von Immobilie handelt es sich?",
        elements: [
          { id: "el-1", type: "radio", options: [
            "Wohnung",
            "Einfamilienhaus",
            "Mehrfamilienhaus",
            "Grundstück",
            "Gewerbeimmobilie"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-3",
        type: "question",
        title: "Wie groß ist die Wohnfläche?",
        elements: [
          { id: "el-1", type: "radio", options: [
            "Unter 50 m²",
            "50 - 100 m²",
            "100 - 150 m²",
            "150 - 200 m²",
            "Über 200 m²"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-4",
        type: "question",
        title: "Wann wurde die Immobilie gebaut?",
        elements: [
          { id: "el-1", type: "radio", options: [
            "Vor 1950",
            "1950 - 1980",
            "1980 - 2000",
            "2000 - 2015",
            "Nach 2015"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-5",
        type: "question",
        title: "Planen Sie einen Verkauf?",
        elements: [
          { id: "el-1", type: "radio", options: [
            "Ja, so schnell wie möglich",
            "Ja, in den nächsten 6 Monaten",
            "Ja, in den nächsten 12 Monaten",
            "Nur zur Orientierung"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-6",
        type: "contact",
        title: "Wohin dürfen wir Ihre Bewertung senden?",
        elements: [
          { id: "el-1", type: "input", placeholder: "Ihr Vorname", required: true },
          { id: "el-2", type: "input", placeholder: "Ihr Nachname", required: true },
          { id: "el-3", type: "input", placeholder: "Ihre E-Mail", required: true },
          { id: "el-4", type: "input", placeholder: "Ihre Telefonnummer", required: true },
          { id: "el-5", type: "input", placeholder: "PLZ der Immobilie", required: true },
        ],
        buttonText: "Bewertung anfordern",
      },
      {
        id: "page-7",
        type: "thankyou",
        title: "Vielen Dank!",
        subtitle: "Ihre Bewertung wird innerhalb von 24 Stunden erstellt und Ihnen per E-Mail zugesendet",
        elements: [],
        showConfetti: true,
      },
    ],
    theme: {
      primaryColor: "#0D9488",
      backgroundColor: "#ffffff",
      textColor: "#1a1a1a",
      fontFamily: "Inter",
    },
  },
  {
    id: "template-handwerk-anfrage",
    slug: "handwerk-anfrage",
    name: "Handwerk-Anfrage",
    description: "Kundenanfragen für Handwerksbetriebe: Leistung, PLZ im Einzugsgebiet, Zeitraum und Rückrufwunsch in 60 Sekunden",
    category: "leads",
    thumbnail: "/templates/portrait/handwerk-anfrage.webp",
    pages: [
      {
        id: "page-1",
        type: "welcome",
        title: "Ihr Projekt. Ein Ansprechpartner. Ein faires Angebot.",
        subtitle: "In 60 Sekunden anfragen, wir melden uns innerhalb eines Werktags bei Ihnen",
        elements: [
          { id: "el-hero", type: "image", imageUrl: "/templates/heroes/handwerk-recruiting.webp", imageAlt: "Handwerker mit Werkzeuggürtel in der Werkstatt" },
          { id: "el-1", type: "list", listStyle: "check", listItems: [
            { id: "li-1", text: "Meisterbetrieb aus Ihrer Region" },
            { id: "li-2", text: "Kostenlose Beratung vor Ort" },
            { id: "li-3", text: "Verbindliches Angebot ohne versteckte Kosten" },
          ]},
        ],
        buttonText: "Anfrage starten",
        backgroundColor: "#FFFBEB",
      },
      {
        id: "page-2",
        type: "question",
        title: "Worum geht es bei Ihrem Projekt?",
        elements: [
          { id: "el-1", type: "radio", label: "Leistung", options: [
            "Badsanierung",
            "Heizung oder Wärmepumpe",
            "Kaminofen oder Kamin",
            "Terrassendach oder Wintergarten",
            "Dach oder Fassade",
            "Etwas anderes"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-3",
        type: "question",
        title: "Wo soll gearbeitet werden?",
        subtitle: "Damit wir prüfen können, ob wir in Ihrer Region tätig sind",
        elements: [
          { id: "el-1", type: "input", label: "PLZ des Objekts", placeholder: "Postleitzahl", required: true, validation: { type: "postalCode" } },
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-4",
        type: "question",
        title: "Wann soll es losgehen?",
        elements: [
          { id: "el-1", type: "radio", label: "Zeitraum", options: [
            "So schnell wie möglich",
            "In 1 bis 3 Monaten",
            "In 3 bis 6 Monaten",
            "Ich informiere mich erst"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-5",
        type: "question",
        title: "Sind Sie Eigentümer der Immobilie?",
        elements: [
          { id: "el-1", type: "radio", label: "Eigentum", options: [
            "Ja, ich bin Eigentümer",
            "Nein, ich bin Mieter",
            "Ich plane gerade einen Kauf"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-6",
        type: "contact",
        title: "Wie erreichen wir Sie am besten?",
        subtitle: "Wir rufen Sie innerhalb eines Werktags zurück und klären die Details",
        elements: [
          { id: "el-1", type: "input", label: "Ihr Name", placeholder: "Vor- und Nachname", required: true, mapToLeadField: "name" },
          { id: "el-2", type: "input", label: "Telefonnummer", placeholder: "Für den Rückruf", required: true, mapToLeadField: "phone", validation: { type: "phone" } },
          { id: "el-3", type: "input", label: "E-Mail", placeholder: "Für die Bestätigung", required: true, mapToLeadField: "email", validation: { type: "email" } },
          { id: "el-4", type: "textarea", label: "Kurze Beschreibung (optional)", placeholder: "Was sollen wir vorab wissen?", mapToLeadField: "message" },
          { id: "el-5", type: "checkbox", label: "Ich bitte um einen Rückruf unter der angegebenen Telefonnummer zu meiner Anfrage.", required: true },
        ],
        buttonText: "Anfrage absenden",
      },
      {
        id: "page-7",
        type: "thankyou",
        title: "Vielen Dank, Ihre Anfrage ist bei uns!",
        subtitle: "Wir melden uns innerhalb eines Werktags telefonisch bei Ihnen.",
        elements: [
          { id: "el-1", type: "text", content: "Eine Bestätigung haben wir Ihnen per E-Mail geschickt. Sie haben noch Fotos oder Pläne? Antworten Sie einfach auf diese E-Mail." },
        ],
        showConfetti: true,
      },
    ],
    theme: {
      primaryColor: "#B45309",
      backgroundColor: "#ffffff",
      textColor: "#1a1a1a",
      fontFamily: "Inter",
    },
  },
  {
    id: "template-kaminofen-anfrage",
    slug: "kaminofen-anfrage",
    name: "Kaminofen-Anfrage",
    description: "Anfragen für Ofen- und Kaminbauer: Ofenart, Schornstein, Raumgröße, PLZ und Rückrufwunsch in 60 Sekunden",
    category: "leads",
    thumbnail: "/templates/portrait/kaminofen-anfrage.webp",
    pages: [
      {
        id: "page-1",
        type: "welcome",
        title: "Ihr neuer Kaminofen vom Fachbetrieb aus Ihrer Region",
        subtitle: "In 60 Sekunden anfragen, wir melden uns innerhalb eines Werktags bei Ihnen",
        elements: [
          { id: "el-hero", type: "image", imageUrl: "/templates/heroes/kaminofen-anfrage.webp", imageAlt: "Schwarzer Kaminofen mit brennendem Feuer im Wohnzimmer" },
          { id: "el-1", type: "list", listStyle: "check", listItems: [
            { id: "li-1", text: "Beratung zu Ofen, Aufstellort und Schornstein" },
            { id: "li-2", text: "Lieferung, Aufbau und Anschluss aus einer Hand" },
            { id: "li-3", text: "Abstimmung mit dem Schornsteinfeger bis zur Abnahme" },
          ]},
        ],
        buttonText: "Anfrage starten",
        backgroundColor: "#FFF7ED",
      },
      {
        id: "page-2",
        type: "question",
        title: "Was planen Sie?",
        elements: [
          { id: "el-1", type: "radio", label: "Vorhaben", options: [
            "Neuer Kaminofen",
            "Pelletofen",
            "Kamin oder Heizkamin",
            "Alten Ofen ersetzen",
            "Ich bin noch unsicher"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-3",
        type: "question",
        title: "Gibt es schon einen Schornstein?",
        elements: [
          { id: "el-1", type: "radio", label: "Schornstein", options: [
            "Ja, ein Schornstein ist vorhanden",
            "Nein, wir brauchen einen",
            "Weiß ich nicht"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-4",
        type: "question",
        title: "Wie groß ist der Raum, den der Ofen heizen soll?",
        elements: [
          { id: "el-1", type: "radio", label: "Raumgröße", options: [
            "Bis 30 m²",
            "30 bis 60 m²",
            "Mehr als 60 m²",
            "Weiß ich nicht genau"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-5",
        type: "question",
        title: "Wo soll der Ofen stehen?",
        subtitle: "Damit wir prüfen können, ob wir in Ihrer Region tätig sind",
        elements: [
          { id: "el-1", type: "input", label: "PLZ des Objekts", placeholder: "Postleitzahl", required: true, validation: { type: "postalCode" } },
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-6",
        type: "question",
        title: "Wann soll der Ofen brennen?",
        elements: [
          { id: "el-1", type: "radio", label: "Zeitraum", options: [
            "So schnell wie möglich",
            "Vor der nächsten Heizsaison",
            "Ich informiere mich erst"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-7",
        type: "contact",
        title: "Wie erreichen wir Sie am besten?",
        subtitle: "Wir rufen Sie innerhalb eines Werktags zurück und vereinbaren einen Beratungstermin",
        elements: [
          { id: "el-1", type: "input", label: "Ihr Name", placeholder: "Vor- und Nachname", required: true, mapToLeadField: "name" },
          { id: "el-2", type: "input", label: "Telefonnummer", placeholder: "Für den Rückruf", required: true, mapToLeadField: "phone", validation: { type: "phone" } },
          { id: "el-3", type: "input", label: "E-Mail", placeholder: "Für die Bestätigung", required: true, mapToLeadField: "email", validation: { type: "email" } },
          { id: "el-4", type: "textarea", label: "Kurze Beschreibung (optional)", placeholder: "Zum Beispiel Wunschmodell oder Besonderheiten am Aufstellort", mapToLeadField: "message" },
          { id: "el-5", type: "checkbox", label: "Ich bitte um einen Rückruf unter der angegebenen Telefonnummer zu meiner Anfrage.", required: true },
        ],
        buttonText: "Anfrage absenden",
      },
      {
        id: "page-8",
        type: "thankyou",
        title: "Vielen Dank, Ihre Anfrage ist bei uns!",
        subtitle: "Wir melden uns innerhalb eines Werktags telefonisch bei Ihnen.",
        elements: [
          { id: "el-1", type: "text", content: "Eine Bestätigung haben wir Ihnen per E-Mail geschickt. Fotos vom Aufstellort und vom Schornstein helfen uns bei der Planung: Antworten Sie einfach auf diese E-Mail." },
        ],
        showConfetti: true,
      },
    ],
    theme: {
      primaryColor: "#C2410C",
      backgroundColor: "#ffffff",
      textColor: "#1a1a1a",
      fontFamily: "Inter",
    },
  },
  {
    id: "template-terrassendach-anfrage",
    slug: "terrassendach-anfrage",
    name: "Terrassendach-Anfrage",
    description: "Anfragen für Terrassendächer und Wintergärten: Dachart, Breite, PLZ, Eigentum und Rückrufwunsch in 60 Sekunden",
    category: "leads",
    thumbnail: "/templates/portrait/terrassendach-anfrage.webp",
    pages: [
      {
        id: "page-1",
        type: "welcome",
        title: "Ihr Terrassendach nach Maß vom Fachbetrieb",
        subtitle: "In 60 Sekunden anfragen, wir melden uns innerhalb eines Werktags bei Ihnen",
        elements: [
          { id: "el-hero", type: "image", imageUrl: "/templates/heroes/terrassendach-anfrage.webp", imageAlt: "Terrassendach aus Aluminium und Glas über einer Terrasse mit Esstisch" },
          { id: "el-1", type: "list", listStyle: "check", listItems: [
            { id: "li-1", text: "Aufmaß und Beratung bei Ihnen vor Ort" },
            { id: "li-2", text: "Planung und Montage aus einer Hand" },
            { id: "li-3", text: "Verbindliches Angebot nach dem Aufmaß" },
          ]},
        ],
        buttonText: "Anfrage starten",
        backgroundColor: "#F0FDFA",
      },
      {
        id: "page-2",
        type: "question",
        title: "Was möchten Sie überdachen lassen?",
        elements: [
          { id: "el-1", type: "radio", label: "Vorhaben", options: [
            "Terrassendach mit Glas",
            "Terrassendach mit Stegplatten",
            "Lamellendach",
            "Wintergarten oder Glashaus",
            "Ich bin noch unsicher"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-3",
        type: "question",
        title: "Wie breit ist Ihre Terrasse ungefähr?",
        elements: [
          { id: "el-1", type: "radio", label: "Breite", options: [
            "Bis 4 Meter",
            "4 bis 6 Meter",
            "Mehr als 6 Meter",
            "Weiß ich noch nicht"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-4",
        type: "question",
        title: "Wo soll das Dach montiert werden?",
        subtitle: "Damit wir prüfen können, ob wir in Ihrer Region tätig sind",
        elements: [
          { id: "el-1", type: "input", label: "PLZ des Objekts", placeholder: "Postleitzahl", required: true, validation: { type: "postalCode" } },
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-5",
        type: "question",
        title: "Wann soll es losgehen?",
        elements: [
          { id: "el-1", type: "radio", label: "Zeitraum", options: [
            "So schnell wie möglich",
            "In 1 bis 3 Monaten",
            "In 3 bis 6 Monaten",
            "Ich informiere mich erst"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-6",
        type: "question",
        title: "Gehört Ihnen die Immobilie?",
        elements: [
          { id: "el-1", type: "radio", label: "Eigentum", options: [
            "Ja, ein Haus",
            "Ja, eine Eigentumswohnung",
            "Nein, ich bin Mieter"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-7",
        type: "contact",
        title: "Wie erreichen wir Sie am besten?",
        subtitle: "Wir rufen Sie innerhalb eines Werktags zurück und vereinbaren einen Termin zum Aufmaß",
        elements: [
          { id: "el-1", type: "input", label: "Ihr Name", placeholder: "Vor- und Nachname", required: true, mapToLeadField: "name" },
          { id: "el-2", type: "input", label: "Telefonnummer", placeholder: "Für den Rückruf", required: true, mapToLeadField: "phone", validation: { type: "phone" } },
          { id: "el-3", type: "input", label: "E-Mail", placeholder: "Für die Bestätigung", required: true, mapToLeadField: "email", validation: { type: "email" } },
          { id: "el-4", type: "textarea", label: "Kurze Beschreibung (optional)", placeholder: "Zum Beispiel Maße, Wunschfarbe oder Besonderheiten", mapToLeadField: "message" },
          { id: "el-5", type: "checkbox", label: "Ich bitte um einen Rückruf unter der angegebenen Telefonnummer zu meiner Anfrage.", required: true },
        ],
        buttonText: "Anfrage absenden",
      },
      {
        id: "page-8",
        type: "thankyou",
        title: "Vielen Dank, Ihre Anfrage ist bei uns!",
        subtitle: "Wir melden uns innerhalb eines Werktags telefonisch bei Ihnen.",
        elements: [
          { id: "el-1", type: "text", content: "Eine Bestätigung haben wir Ihnen per E-Mail geschickt. Fotos von Terrasse und Hauswand helfen uns bei der Planung: Antworten Sie einfach auf diese E-Mail." },
        ],
        showConfetti: true,
      },
    ],
    theme: {
      primaryColor: "#0F766E",
      backgroundColor: "#ffffff",
      textColor: "#1a1a1a",
      fontFamily: "Inter",
    },
  },
  {
    id: "template-onboarding",
    slug: "agentur-onboarding",
    name: "Agentur Onboarding",
    description: "Beschleunige den Start mit neuen Kunden und Projekten",
    category: "leads",
    thumbnail: "/templates/onboarding.webp",
    pages: [
      {
        id: "page-1",
        type: "welcome",
        title: "Willkommen zu deinem Agentur Onboarding!",
        subtitle: "Beantworte ein paar kurze Fragen, damit wir optimal für dich vorbereitet sind",
        elements: [],
        buttonText: "Los geht's",
        backgroundColor: "#F5F3FF",
      },
      {
        id: "page-2",
        type: "question",
        title: "In welcher Branche bist du tätig?",
        elements: [
          { id: "el-hero", type: "image", imageUrl: "/templates/heroes/agentur-onboarding.webp", imageAlt: "Handschlag im Meetingraum" },
          { id: "el-1", type: "radio", options: [
            "E-Commerce / Online-Shop",
            "Dienstleistung / Beratung",
            "SaaS / Software",
            "Lokales Geschäft",
            "Sonstiges"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-3",
        type: "question",
        title: "Was sind deine Hauptziele?",
        elements: [
          { id: "el-1", type: "radio", options: [
            "Mehr Leads generieren",
            "Mehr Umsatz erzielen",
            "Markenbekanntheit steigern",
            "Neue Mitarbeiter gewinnen",
            "Prozesse optimieren"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-4",
        type: "question",
        title: "Welches Budget steht monatlich zur Verfügung?",
        elements: [
          { id: "el-1", type: "radio", options: [
            "Unter 1.000€",
            "1.000€ - 3.000€",
            "3.000€ - 5.000€",
            "5.000€ - 10.000€",
            "Über 10.000€"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-5",
        type: "contact",
        title: "Deine Projektdetails",
        subtitle: "Je mehr wir wissen, desto besser können wir dich unterstützen",
        elements: [
          { id: "el-1", type: "input", placeholder: "Dein Unternehmen", required: true },
          { id: "el-2", type: "input", placeholder: "Deine Website (falls vorhanden)" },
          { id: "el-3", type: "input", placeholder: "Dein Name", required: true },
          { id: "el-4", type: "input", placeholder: "Deine E-Mail", required: true },
          { id: "el-5", type: "textarea", placeholder: "Gibt es etwas, das wir noch wissen sollten?" },
        ],
        buttonText: "Onboarding abschließen",
      },
      {
        id: "page-6",
        type: "thankyou",
        title: "Perfekt!",
        subtitle: "Wir haben alle Informationen erhalten und melden uns in Kürze mit den nächsten Schritten",
        elements: [],
        showConfetti: true,
      },
    ],
    theme: {
      primaryColor: "#8B5CF6",
      backgroundColor: "#ffffff",
      textColor: "#1a1a1a",
      fontFamily: "Inter",
    },
  },
  // ============ WEITERE VORLAGEN ============
  {
    id: "template-quiz",
    slug: "quiz",
    name: "Interaktives Quiz",
    description: "Qualifiziere Leads mit einem unterhaltsamen Quiz",
    category: "quiz",
    thumbnail: "/templates/quiz.webp",
    pages: [
      {
        id: "page-1",
        type: "welcome",
        title: "Finde heraus, welcher Typ du bist!",
        subtitle: "Beantworte 3 kurze Fragen",
        elements: [],
        buttonText: "Quiz starten",
        backgroundColor: "#ECFDF5",
      },
      {
        id: "page-2",
        type: "question",
        title: "Das Persönlichkeits-Quiz",
        // Quiz-Element aus shared/quiz-template.ts — eine Quelle für Client
        // und Server-Seed (server/storage.ts).
        elements: [quizTemplateElement],
        buttonText: "Weiter",
      },
      {
        id: "page-3",
        type: "contact",
        title: "Fast geschafft!",
        subtitle: "Wohin sollen wir dein Ergebnis senden?",
        elements: [
          { id: "el-hero", type: "image", imageUrl: "/templates/heroes/quiz.webp", imageAlt: "Frau beantwortet Quiz am Smartphone" },
          { id: "el-1", type: "input", placeholder: "Deine E-Mail", required: true },
        ],
        buttonText: "Ergebnis anzeigen",
      },
      {
        id: "page-4",
        type: "thankyou",
        title: "Dein Ergebnis ist da!",
        subtitle: "Wir senden dir die Details per E-Mail",
        elements: [],
        showConfetti: true,
      },
    ],
    theme: {
      primaryColor: "#10B981",
      backgroundColor: "#ffffff",
      textColor: "#1a1a1a",
      fontFamily: "Inter",
    },
  },
  {
    id: "template-sales",
    slug: "coaching-angebot",
    name: "Coaching Angebot",
    description: "Präsentiere dein Coaching klar und konvertiere zu Kunden",
    category: "sales",
    thumbnail: "/templates/sales.webp",
    pages: [
      {
        id: "page-1",
        type: "welcome",
        title: "Erreiche deine Ziele mit persönlichem Coaching",
        subtitle: "1:1 Begleitung für deinen Erfolg",
        elements: [
          { id: "el-hero", type: "image", imageUrl: "/templates/heroes/coaching-angebot.webp", imageAlt: "Business-Coach mit freundlichem Lächeln" },
          { id: "el-1", type: "list", listStyle: "check", listItems: [
            { id: "li-1", text: "Individuelle Strategien" },
            { id: "li-2", text: "Persönliche Betreuung" },
            { id: "li-3", text: "Nachweisbare Ergebnisse" },
          ]},
        ],
        buttonText: "Mehr erfahren",
        backgroundColor: "#FEF2F2",
      },
      {
        id: "page-2",
        type: "question",
        title: "Was möchtest du erreichen?",
        elements: [
          { id: "el-1", type: "radio", options: [
            "Mehr Umsatz & Kunden",
            "Bessere Work-Life-Balance",
            "Team aufbauen & führen",
            "Persönliche Entwicklung"
          ]},
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-3",
        type: "question",
        title: "Welches Paket passt zu dir?",
        elements: [
          { id: "el-1", type: "radio", options: [
            "Starter - 497€/Monat",
            "Professional - 997€/Monat",
            "VIP - 1.997€/Monat"
          ]},
        ],
        buttonText: "Auswählen",
      },
      {
        id: "page-4",
        type: "contact",
        title: "Lass uns starten",
        subtitle: "Buche jetzt dein kostenloses Erstgespräch",
        elements: [
          { id: "el-1", type: "input", placeholder: "Dein Name", required: true },
          { id: "el-2", type: "input", placeholder: "Deine E-Mail", required: true },
          { id: "el-3", type: "input", placeholder: "Deine Telefonnummer", required: true },
        ],
        buttonText: "Erstgespräch buchen",
      },
      {
        id: "page-5",
        type: "thankyou",
        title: "Ausgezeichnet!",
        subtitle: "Wir melden uns innerhalb von 24 Stunden bei dir",
        elements: [],
        showConfetti: true,
      },
    ],
    theme: {
      primaryColor: "#DC2626",
      backgroundColor: "#ffffff",
      textColor: "#1a1a1a",
      fontFamily: "Inter",
    },
  },
  // ============ UMFRAGE VORLAGEN ============
  {
    id: "template-survey",
    slug: "umfrage",
    name: "Umfrage",
    description: "Erhalte wertvolle Einblicke von deiner Zielgruppe",
    category: "survey",
    thumbnail: "/templates/umfrage.webp",
    pages: [
      {
        id: "page-1",
        type: "welcome",
        title: "Deine Meinung zählt!",
        subtitle: "Diese kurze Umfrage dauert nur 2 Minuten",
        elements: [
          { id: "el-hero", type: "image", imageUrl: "/templates/heroes/umfrage.webp", imageAlt: "Kundin gibt Bewertung am Tablet" },
          { id: "el-1", type: "text", content: "Hilf uns, besser zu werden und teile deine Erfahrungen mit uns." },
        ],
        buttonText: "Umfrage starten",
        backgroundColor: "#F0F9FF",
      },
      {
        id: "page-2",
        type: "question",
        title: "Wie zufrieden bist du mit unserem Service?",
        elements: [
          { id: "el-1", type: "radio", options: ["Sehr zufrieden", "Zufrieden", "Neutral", "Unzufrieden", "Sehr unzufrieden"] },
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-3",
        type: "question",
        title: "Was gefällt dir am besten?",
        elements: [
          { id: "el-1", type: "radio", options: ["Qualität", "Preis", "Kundenservice", "Benutzerfreundlichkeit", "Sonstiges"] },
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-4",
        type: "question",
        title: "Was können wir verbessern?",
        elements: [
          { id: "el-1", type: "textarea", placeholder: "Dein Feedback hier...", required: false },
        ],
        buttonText: "Weiter",
      },
      {
        id: "page-5",
        type: "question",
        title: "Würdest du uns weiterempfehlen?",
        elements: [
          { id: "el-1", type: "radio", options: ["Ja, auf jeden Fall", "Wahrscheinlich", "Vielleicht", "Eher nicht", "Nein"] },
        ],
        buttonText: "Abschließen",
      },
      {
        id: "page-6",
        type: "thankyou",
        title: "Vielen Dank für dein Feedback!",
        subtitle: "Deine Meinung hilft uns, jeden Tag ein bisschen besser zu werden.",
        elements: [],
        showConfetti: true,
      },
    ],
    theme: {
      primaryColor: "#0EA5E9",
      backgroundColor: "#ffffff",
      textColor: "#1a1a1a",
      fontFamily: "Inter",
    },
  },
];

// Also export as funnelTemplates for backward compatibility
export const funnelTemplates = defaultTemplates;

// In der Auswahl sichtbare Templates (ohne `hidden`-Vorlagen — aktuell keine).
export const visibleTemplates = defaultTemplates.filter((t) => !t.hidden);

// Template categories for filtering UI — Zählungen basieren auf den SICHTBAREN
// Templates; Kategorien ohne sichtbare Vorlage fallen automatisch raus.
export const templateCategories = [
  { id: "all", name: "Alle" },
  { id: "leads", name: "Lead-Generierung" },
  { id: "sales", name: "Verkauf" },
  { id: "recruiting", name: "Recruiting" },
  { id: "webinar", name: "Webinar" },
  { id: "quiz", name: "Quiz" },
  { id: "survey", name: "Umfrage" },
]
  .map((c) => ({
    ...c,
    count: c.id === "all" ? visibleTemplates.length : visibleTemplates.filter(t => t.category === c.id).length,
  }))
  .filter((c) => c.id === "all" || c.count > 0);

export function getTemplateById(id: string): ClientTemplate | undefined {
  // Auch ausgeblendete Templates bleiben per ID auffindbar (z. B. für Bestands-Funnels).
  return defaultTemplates.find(t => t.id === id);
}

export function getTemplateBySlug(slug: string | undefined): ClientTemplate | undefined {
  if (!slug) return undefined;
  // Nur sichtbare Templates sind öffentlich erreichbar (/vorlagen/:slug).
  return visibleTemplates.find(t => t.slug === slug);
}

export function getTemplatesByCategory(category: string): ClientTemplate[] {
  if (category === "all") return visibleTemplates;
  return visibleTemplates.filter(t => t.category === category);
}

export function createBlankFunnel(): { pages: FunnelPage[], theme: ClientTemplate["theme"] } {
  return {
    pages: [
      {
        id: "page-1",
        type: "welcome",
        title: "Willkommen",
        subtitle: "Füge hier deinen Untertitel ein",
        elements: [],
        buttonText: "Weiter",
        backgroundColor: "#F5F3FF",
      },
    ],
    theme: {
      primaryColor: "#7C3AED",
      backgroundColor: "#ffffff",
      textColor: "#1a1a1a",
      fontFamily: "Inter",
    },
  };
}
