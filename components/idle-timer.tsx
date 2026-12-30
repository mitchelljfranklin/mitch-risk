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
import { announceIdleActivity } from "@/lib/idle-activity";
import {
  createIdleTimerController,
  type IdleTimerController,
} from "@/lib/idle-timer-controller";

type IdleTimerProps = {
  timeoutMinutes: number;
};

export function IdleTimer({ timeoutMinutes }: IdleTimerProps) {
  const translations = useTranslations("Shell.idle");
  const [countdown, setCountdown] = useState(0);
  const controllerRef = useRef<IdleTimerController | null>(null);

  useEffect(() => {
    const now = Date.now();
    announceIdleActivity(now);
    void refreshSessionActivityAction()
      .then((active) => {
        if (!active) void signOutAction();
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (timeoutMinutes <= 0) return;
    const controller = createIdleTimerController({
      timeoutMinutes,
      onCountdownChange: setCountdown,
      refreshSessionActivity: refreshSessionActivityAction,
      signOut: signOutAction,
      eventTarget: window,
    });
    controllerRef.current = controller;
    controller.start();
    return () => {
      controller.stop();
      if (controllerRef.current === controller) {
        controllerRef.current = null;
      }
    };
  }, [timeoutMinutes]);

  function staySignedIn() {
    void controllerRef.current?.staySignedIn();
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
