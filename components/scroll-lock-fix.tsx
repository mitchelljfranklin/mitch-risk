"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

const OPEN_MODAL_SELECTOR = [
  '[data-slot="dialog-content"][data-state="open"]',
  '[data-slot="alert-dialog-content"][data-state="open"]',
  '[data-slot="sheet-content"][data-state="open"]',
].join(",");

export function ScrollLockFix() {
  const pathname = usePathname();

  useEffect(() => {
    if (document.querySelector(OPEN_MODAL_SELECTOR)) {
      return;
    }
    document.body.style.removeProperty("overflow");
    document.body.style.removeProperty("pointer-events");
  }, [pathname]);

  return null;
}
