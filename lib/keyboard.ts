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
