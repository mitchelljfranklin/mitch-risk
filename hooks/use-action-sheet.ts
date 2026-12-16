"use client";

import { useRef, useState } from "react";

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
