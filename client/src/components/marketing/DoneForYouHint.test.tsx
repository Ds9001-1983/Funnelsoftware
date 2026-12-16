import { describe, it, expect } from "vitest";
import { render, screen } from "@/test/test-utils";
import { DoneForYouHint } from "./DoneForYouHint";

describe("DoneForYouHint", () => {
  it("zeigt die Frage und verlinkt in neuem Tab auf das Anfrage-System", () => {
    render(<DoneForYouHint />);

    expect(screen.getByRole("heading", { name: "Lieber machen lassen?" })).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /Anfrage-System von SUPERBRAND/ });
    expect(link).toHaveAttribute("href", "https://superbrand.marketing/leistungen/anfrage-system");
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("gibt trichterwerk.de als Herkunft mit (noopener ohne noreferrer)", () => {
    render(<DoneForYouHint />);

    // Ohne noreferrer sieht superbrand.marketing, dass der Besuch von trichterwerk.de kommt.
    const rel = screen.getByRole("link", { name: /Anfrage-System/ }).getAttribute("rel") ?? "";
    expect(rel.split(" ")).toContain("noopener");
    expect(rel).not.toContain("noreferrer");
  });
});
