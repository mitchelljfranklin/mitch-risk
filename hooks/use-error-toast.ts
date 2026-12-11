"use client";

import { useEffect, useRef } from "react";
import { toast } from "sonner";

export function useErrorToast(error: unknown, message: string) {
  const shownError = useRef<unknown>(null);

  useEffect(() => {
    if (!error || error === shownError.current) return;

    shownError.current = error;
    toast.error(message);
  }, [error, message]);
}
