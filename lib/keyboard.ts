type KeyboardTargetLike = {
  tagName?: string;
  isContentEditable?: boolean;
  closest?: (selector: string) => unknown;
};

const EDITABLE_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

export function isEditableKeyboardTarget(target: unknown): boolean {
  if (!target || typeof target !== "object") {
    return false;
  }
  const candidate = target as KeyboardTargetLike;
  if (candidate.isContentEditable) {
    return true;
  }
  const tagName = candidate.tagName?.toUpperCase();
  if (tagName && EDITABLE_TAGS.has(tagName)) {
    return true;
  }
  if (typeof candidate.closest === "function") {
    return candidate.closest("[contenteditable]") !== null;
  }
  return false;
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
