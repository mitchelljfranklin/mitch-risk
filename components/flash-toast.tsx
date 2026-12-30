"use client";

import { useEffect, useRef } from "react";
import { toast } from "sonner";

type FlashToastProps = {
  message: string;
  variant?: "success" | "error" | "info";
  clearQueryParams?: readonly string[];
};

export function FlashToast({
  message,
  variant = "success",
  clearQueryParams,
}: FlashToastProps) {
  const lastShownKey = useRef<string | null>(null);

  useEffect(() => {
    const key = `${variant}:${message}`;
    if (message && lastShownKey.current !== key) {
      lastShownKey.current = key;
      if (variant === "error") {
        toast.error(message);
      } else if (variant === "info") {
        toast(message, { icon: undefined });
      } else {
        toast.success(message);
      }
    }
    if (clearQueryParams && clearQueryParams.length > 0) {
      const url = new URL(window.location.href);
      let changed = false;
      for (const param of clearQueryParams) {
        if (url.searchParams.has(param)) {
          url.searchParams.delete(param);
          changed = true;
        }
      }
      if (changed) {
        window.history.replaceState(
          window.history.state,
          "",
          `${url.pathname}${url.search}${url.hash}`,
        );
      }
    }
  }, [message, variant, clearQueryParams]);

  return null;
}
