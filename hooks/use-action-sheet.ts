"use client";

import { useCallback, useRef, useState } from "react";

function focusMainFallback() {
  const fallback =
    document.getElementById("main-content") ??
    document.querySelector<HTMLElement>("main");
  if (!fallback) return;
  if (!fallback.hasAttribute("tabindex")) {
    fallback.setAttribute("tabindex", "-1");
  }
  fallback.focus({ preventScroll: true });
}

function focusElementOrMain(trigger: HTMLButtonElement | null) {
  if (typeof window === "undefined") return;
  window.setTimeout(() => {
    if (trigger?.isConnected && !trigger.disabled) {
      trigger.focus();
      if (document.activeElement === trigger) return;
    }
    focusMainFallback();
  }, 0);
}

// Returns focus to the element that opened a controlled sheet, falling back to
// the main landmark when that trigger is gone (for example after navigation).
export function useSheetTriggerFocus() {
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const rememberTrigger = useCallback((trigger: HTMLButtonElement | null) => {
    triggerRef.current = trigger;
  }, []);

  const restoreFocus = useCallback(() => {
    focusElementOrMain(triggerRef.current);
  }, []);

  return { triggerRef, rememberTrigger, restoreFocus };
}

export function useActionSheet<TSource>() {
  const [selected, setSelected] = useState<TSource | null>(null);
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  function openWith(nextSelection: TSource, trigger: HTMLButtonElement) {
    triggerRef.current = trigger;
    setSelected(nextSelection);
    setOpen(true);
  }

  function handleCloseAutoFocus(event: Event) {
    event.preventDefault();
    triggerRef.current?.focus();
  }

  return {
    selected,
    open,
    setOpen,
    openWith,
    handleCloseAutoFocus,
  };
}
