import { describe, expect, it } from "vitest";

import { isEditableKeyboardTarget } from "@/lib/keyboard";

describe("isEditableKeyboardTarget", () => {
  it("recognises form controls by tag name", () => {
    expect(isEditableKeyboardTarget({ tagName: "INPUT" })).toBe(true);
    expect(isEditableKeyboardTarget({ tagName: "textarea" })).toBe(true);
    expect(isEditableKeyboardTarget({ tagName: "SELECT" })).toBe(true);
    expect(isEditableKeyboardTarget({ tagName: "BUTTON" })).toBe(false);
    expect(isEditableKeyboardTarget({ tagName: "DIV" })).toBe(false);
  });

  it("recognises contenteditable elements and their descendants", () => {
    expect(isEditableKeyboardTarget({ isContentEditable: true })).toBe(true);
    expect(
      isEditableKeyboardTarget({
        tagName: "SPAN",
        closest: (selector: string) =>
          selector === "[contenteditable]" ? {} : null,
      }),
    ).toBe(true);
    expect(
      isEditableKeyboardTarget({
        tagName: "SPAN",
        closest: () => null,
      }),
    ).toBe(false);
  });

  it("ignores missing or non-element targets", () => {
    expect(isEditableKeyboardTarget(null)).toBe(false);
    expect(isEditableKeyboardTarget(undefined)).toBe(false);
    expect(isEditableKeyboardTarget("text")).toBe(false);
  });
});
