import { describe, it, expect, vi, beforeEach } from "vitest";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { render, screen } from "@/test/test-utils";
import AudienceFunnel from "./audience-funnel";

// Der Header fragt nur ab, ob jemand angemeldet ist.
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ isAuthenticated: false }) }));

function renderAt(path: string) {
  const { hook } = memoryLocation({ path, static: true });
  return render(
    <Router hook={hook}>
      <AudienceFunnel />
    </Router>,
  );
}

describe("Zielgruppen-Seiten: Hinweis „Lieber machen lassen?“", () => {
  beforeEach(() => {
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  });

  it.each(["/lead-funnel", "/photovoltaik-funnel"])("zeigt den Hinweis auf %s", (path) => {
    renderAt(path);

    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Lieber machen lassen?" })).toBeInTheDocument();
  });

  it.each(["/recruiting-funnel", "/quiz-funnel"])("zeigt ihn nicht auf %s", (path) => {
    renderAt(path);

    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Lieber machen lassen?" })).not.toBeInTheDocument();
  });
});
