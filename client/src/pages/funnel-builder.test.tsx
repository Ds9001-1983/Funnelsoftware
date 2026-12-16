import { describe, it, expect, vi, beforeEach } from "vitest";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { render, screen } from "@/test/test-utils";
import FunnelBuilder from "./funnel-builder";

// Der Header fragt nur ab, ob jemand angemeldet ist.
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ isAuthenticated: false }) }));

describe("Funnel-Builder-Seite", () => {
  beforeEach(() => {
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  });

  it("zeigt den Hinweis „Lieber machen lassen?“ mit Link auf das Anfrage-System", () => {
    const { hook } = memoryLocation({ path: "/funnel-builder", static: true });
    render(
      <Router hook={hook}>
        <FunnelBuilder />
      </Router>,
    );

    expect(screen.getByRole("heading", { name: "Lieber machen lassen?" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Anfrage-System von SUPERBRAND/ })).toHaveAttribute(
      "href",
      "https://superbrand.marketing/leistungen/anfrage-system",
    );
  });
});
