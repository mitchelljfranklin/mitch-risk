import { describe, expect, it } from "vitest";

import {
  isCommandPaletteShortcut,
  isEditableKeyboardTarget,
} from "@/lib/keyboard";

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

describe("isCommandPaletteShortcut", () => {
  it("matches unmodified primary-modifier K", () => {
    expect(isCommandPaletteShortcut({ key: "k", ctrlKey: true })).toBe(true);
    expect(isCommandPaletteShortcut({ key: "k", metaKey: true })).toBe(true);
    expect(isCommandPaletteShortcut({ key: "K", ctrlKey: true })).toBe(true);
  });

  it("ignores repeats, extra modifiers, other keys, and handled events", () => {
    expect(
      isCommandPaletteShortcut({ key: "k", ctrlKey: true, repeat: true }),
    ).toBe(false);
    expect(
      isCommandPaletteShortcut({
        key: "k",
        ctrlKey: true,
        defaultPrevented: true,
      }),
    ).toBe(false);
    expect(
      isCommandPaletteShortcut({ key: "k", ctrlKey: true, shiftKey: true }),
    ).toBe(false);
    expect(
      isCommandPaletteShortcut({ key: "k", ctrlKey: true, altKey: true }),
    ).toBe(false);
    expect(isCommandPaletteShortcut({ key: "k" })).toBe(false);
    expect(isCommandPaletteShortcut({ key: "j", ctrlKey: true })).toBe(false);
  });
});
