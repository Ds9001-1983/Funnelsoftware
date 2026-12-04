import { describe, expect, it } from "vitest";
import type { PageElement } from "@shared/schema";
import { validateField } from "./FormFieldWithValidation";

const postal = (validation: PageElement["validation"] = {}, required = true): PageElement => ({
  id: "plz", type: "input", label: "PLZ", required, validation: { type: "postalCode", ...validation },
});

describe("validateField: Postleitzahl", () => {
  it("verlangt eine gültige PLZ", () => {
    expect(validateField(postal(), "4210")).toEqual({ isValid: true });
    expect(validateField(postal(), "42103")).toEqual({ isValid: true });
    expect(validateField(postal(), "421")).toEqual({ isValid: false, errorMessage: "Bitte geben Sie eine gültige Postleitzahl ein" });
    expect(validateField(postal(), "")).toMatchObject({ isValid: false });
    expect(validateField(postal({}, false), "")).toEqual({ isValid: true });
  });

  it("weist PLZ außerhalb des Einzugsgebiets mit der eigenen Meldung ab", () => {
    const element = postal({ serviceArea: "42, 40210-40629", errorMessage: "Wir arbeiten nur im Bergischen Land." });
    expect(validateField(element, "42103")).toEqual({ isValid: true });
    expect(validateField(element, "50667")).toEqual({ isValid: false, errorMessage: "Wir arbeiten nur im Bergischen Land." });
    expect(validateField(postal({ serviceArea: "42" }), "50667").errorMessage).toMatch(/nicht tätig/);
  });
});
