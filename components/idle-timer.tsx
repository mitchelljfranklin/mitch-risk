"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  refreshSessionActivityAction,
  signOutAction,
} from "@/lib/actions/auth";
import { isIdleWarningDue } from "@/lib/session";

type IdleTimerProps = {
  timeoutMinutes: number;
};

const COUNTDOWN_SECONDS = 60;
const SERVER_PING_INTERVAL_MS = 30_000;

export function IdleTimer({ timeoutMinutes }: IdleTimerProps) {
  const translations = useTranslations("Shell.idle");
  const [countdown, setCountdown] = useState(0);
  const countdownRef = useRef(0);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastServerPingRef = useRef(0);

  useEffect(() => {
    lastServerPingRef.current = Date.now();
    void refreshSessionActivityAction()
      .then((active) => {
        if (!active) void signOutAction();
      })
      .catch(() => undefined);
  }, []);

  // Reset when timeout changes
  useEffect(() => {
    if (timeoutMinutes <= 0) return;

    function pingServer() {
      lastServerPingRef.current = Date.now();
      void refreshSessionActivityAction()
        .then((active) => {
          if (!active) void signOutAction();
        })
        .catch(() => undefined);
    }

    function onActivity() {
      if (countdownRef.current > 0) return;
      if (Date.now() - lastServerPingRef.current >= SERVER_PING_INTERVAL_MS) {
        pingServer();
      }
    }

    window.addEventListener("mousemove", onActivity);
    window.addEventListener("keydown", onActivity);
    window.addEventListener("click", onActivity);
    window.addEventListener("scroll", onActivity);
    window.addEventListener("touchstart", onActivity);

    const interval = setInterval(() => {
      if (countdownRef.current > 0) return;

      if (
        isIdleWarningDue({
          lastServerPingAt: new Date(lastServerPingRef.current),
          timeoutMinutes,
          countdownSeconds: COUNTDOWN_SECONDS,
        })
      ) {
        countdownRef.current = COUNTDOWN_SECONDS;
        setCountdown(COUNTDOWN_SECONDS);
      }
    }, 1000);

    return () => {
      clearInterval(interval);
      window.removeEventListener("mousemove", onActivity);
      window.removeEventListener("keydown", onActivity);
      window.removeEventListener("click", onActivity);
      window.removeEventListener("scroll", onActivity);
      window.removeEventListener("touchstart", onActivity);
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, [timeoutMinutes]);

  // Countdown tick
  useEffect(() => {
    if (countdown <= 0) return;

    const timer = setTimeout(() => {
      const next = countdown - 1;
      countdownRef.current = next;
      setCountdown(next);

      if (next <= 0) {
        signOutAction();
      }
    }, 1000);

    timeoutRef.current = timer;
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [countdown]);

  async function staySignedIn() {
    const active = await refreshSessionActivityAction().catch(() => false);
    if (!active) {
      await signOutAction();
      return;
    }
    lastServerPingRef.current = Date.now();
    countdownRef.current = 0;
    setCountdown(0);
  }

  if (timeoutMinutes <= 0 || countdown <= 0) return null;

  return (
    // Deliberately non-dismissable: Escape/outside clicks are ignored so the
    // countdown cannot be hidden while the session is still about to expire.
    <AlertDialog open>
      <AlertDialogContent className="max-w-sm text-center">
        <AlertDialogHeader>
          <AlertDialogTitle>{translations("title")}</AlertDialogTitle>
          <AlertDialogDescription aria-live="assertive">
            {translations("description", { countdown })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="justify-center sm:justify-center">
          <AlertDialogAction onClick={staySignedIn}>
            {translations("staySignedIn")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
