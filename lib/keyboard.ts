function isElementTarget(target: unknown): target is Element {
  return typeof Element !== "undefined" && target instanceof Element;
}

function targetClosest(target: unknown, selector: string): boolean {
  if (!isElementTarget(target)) {
    return false;
  }
  return target.closest(selector) !== null;
}

const EDITABLE_SELECTOR = [
  "input",
  "textarea",
  "select",
  '[contenteditable="true"]',
  '[contenteditable=""]',
  '[contenteditable="plaintext-only"]',
  '[role="textbox"]',
  '[role="combobox"]',
  '[role="searchbox"]',
].join(", ");

const RICH_TEXT_SELECTOR = [
  '[contenteditable="true"]',
  '[contenteditable=""]',
  '[contenteditable="plaintext-only"]',
  '[role="textbox"]',
].join(", ");

export function isEditableEventTarget(target: EventTarget | null): boolean {
  if (typeof document !== "undefined" && document.designMode === "on") {
    return true;
  }
  return targetClosest(target, EDITABLE_SELECTOR);
}

export function isRichTextTarget(target: EventTarget | null): boolean {
  if (typeof document !== "undefined" && document.designMode === "on") {
    return true;
  }
  return targetClosest(target, RICH_TEXT_SELECTOR);
}

export function hasOpenModal(): boolean {
  if (typeof document === "undefined") {
    return false;
  }
  return (
    document.querySelector('[role="dialog"], [role="alertdialog"]') !== null
  );
}

type KeyboardShortcutEventLike = {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  repeat?: boolean;
  defaultPrevented?: boolean;
};

export function isCommandPaletteShortcut(
  event: KeyboardShortcutEventLike,
): boolean {
  return (
    !event.defaultPrevented &&
    !event.repeat &&
    (event.metaKey === true || event.ctrlKey === true) &&
    event.altKey !== true &&
    event.shiftKey !== true &&
    event.key.toLowerCase() === "k"
  );
}

export type SidebarToggleBlockState = {
  editableTarget: boolean;
  richTextTarget: boolean;
  dialogOpen: boolean;
  altKey: boolean;
  shiftKey: boolean;
  repeat: boolean;
  isComposing: boolean;
};

export function isSidebarToggleBlocked(
  state: SidebarToggleBlockState,
): boolean {
  return (
    state.editableTarget ||
    state.richTextTarget ||
    state.dialogOpen ||
    state.altKey ||
    state.shiftKey ||
    state.repeat ||
    state.isComposing
  );
}
