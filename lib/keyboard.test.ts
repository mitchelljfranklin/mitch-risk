import { describe, expect, it } from "vitest";

import {
  hasOpenModal,
  isCommandPaletteShortcut,
  isEditableEventTarget,
  isRichTextTarget,
  isSidebarToggleBlocked,
} from "@/lib/keyboard";

describe("event target guards", () => {
  it("accepts no DOM targets outside the browser", () => {
    expect(isEditableEventTarget(null)).toBe(false);
    expect(isRichTextTarget(null)).toBe(false);
    expect(hasOpenModal()).toBe(false);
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
    expect(isCommandPaletteShortcut({ key: "b", ctrlKey: true })).toBe(false);
  });
});

describe("isSidebarToggleBlocked", () => {
  const allowed = {
    editableTarget: false,
    richTextTarget: false,
    dialogOpen: false,
    altKey: false,
    shiftKey: false,
    repeat: false,
    isComposing: false,
  };

  it("allows Ctrl/Cmd+B on a plain page", () => {
    expect(isSidebarToggleBlocked(allowed)).toBe(false);
  });

  it("blocks in editors, modals, and with other modifiers", () => {
    expect(isSidebarToggleBlocked({ ...allowed, editableTarget: true })).toBe(
      true,
    );
    expect(isSidebarToggleBlocked({ ...allowed, richTextTarget: true })).toBe(
      true,
    );
    expect(isSidebarToggleBlocked({ ...allowed, dialogOpen: true })).toBe(true);
    expect(isSidebarToggleBlocked({ ...allowed, altKey: true })).toBe(true);
    expect(isSidebarToggleBlocked({ ...allowed, shiftKey: true })).toBe(true);
    expect(isSidebarToggleBlocked({ ...allowed, repeat: true })).toBe(true);
    expect(isSidebarToggleBlocked({ ...allowed, isComposing: true })).toBe(
      true,
    );
  });
});
