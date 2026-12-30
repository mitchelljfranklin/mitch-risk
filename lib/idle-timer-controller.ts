import {
  IDLE_ACTIVITY_STORAGE_KEY,
  announceIdleActivity,
  parseIdleActivityTimestamp,
} from "@/lib/idle-activity";
import { isIdleWarningDue } from "@/lib/session";

export type IdleTimerEventTarget = {
  addEventListener(type: string, listener: EventListener): void;
  removeEventListener(type: string, listener: EventListener): void;
};

export type IdleTimerControllerOptions = {
  timeoutMinutes: number;
  countdownSeconds?: number;
  serverPingIntervalMs?: number;
  onCountdownChange: (countdown: number) => void;
  refreshSessionActivity: () => Promise<boolean>;
  signOut: () => Promise<void>;
  eventTarget?: IdleTimerEventTarget;
};

export type IdleTimerController = {
  start: () => void;
  stop: () => void;
  staySignedIn: () => Promise<void>;
};

const ACTIVITY_EVENTS = [
  "mousemove",
  "keydown",
  "click",
  "scroll",
  "touchstart",
] as const;

export function createIdleTimerController(
  options: IdleTimerControllerOptions,
): IdleTimerController {
  const countdownSeconds = options.countdownSeconds ?? 60;
  const serverPingIntervalMs = options.serverPingIntervalMs ?? 30_000;
  const eventTarget = options.eventTarget;
  let started = false;
  let countdown = 0;
  let lastServerPingAt = 0;
  let checkingSession = false;
  let checkSequence = 0;
  let interval: ReturnType<typeof setInterval> | null = null;
  let countdownTimer: ReturnType<typeof setTimeout> | null = null;

  function updateCountdown(next: number): void {
    countdown = next;
    options.onCountdownChange(next);
  }

  function clearCountdownTimer(): void {
    if (!countdownTimer) return;
    clearTimeout(countdownTimer);
    countdownTimer = null;
  }

  function signOut(): void {
    void options.signOut();
  }

  function pingServer(): void {
    const now = Date.now();
    lastServerPingAt = now;
    announceIdleActivity(now);
    void options
      .refreshSessionActivity()
      .then((active) => {
        if (!active) signOut();
      })
      .catch(() => undefined);
  }

  function scheduleCountdownTick(): void {
    clearCountdownTimer();
    if (countdown <= 0) return;
    countdownTimer = setTimeout(() => {
      countdownTimer = null;
      const next = countdown - 1;
      updateCountdown(next);
      if (next > 0) {
        scheduleCountdownTick();
        return;
      }
      const sequence = ++checkSequence;
      checkingSession = true;
      void options
        .refreshSessionActivity()
        .then((active) => {
          if (sequence !== checkSequence) return;
          if (!active) {
            signOut();
            return;
          }
          const now = Date.now();
          lastServerPingAt = now;
          checkingSession = false;
          clearCountdownTimer();
          updateCountdown(0);
          announceIdleActivity(now);
        })
        .catch(() => {
          if (sequence === checkSequence) {
            checkingSession = false;
          }
        });
    }, 1000);
  }

  function onActivity(): void {
    if (countdown > 0) return;
    if (Date.now() - lastServerPingAt >= serverPingIntervalMs) {
      pingServer();
    }
  }

  function onStorage(event: Event): void {
    const storageEvent = event as StorageEvent;
    if (storageEvent.key !== IDLE_ACTIVITY_STORAGE_KEY) return;
    const activityAt = parseIdleActivityTimestamp(storageEvent.newValue);
    if (activityAt === null || activityAt <= lastServerPingAt) return;
    lastServerPingAt = activityAt;
    checkSequence += 1;
    checkingSession = false;
    clearCountdownTimer();
    updateCountdown(0);
  }

  function start(): void {
    if (started || options.timeoutMinutes <= 0 || !eventTarget) return;
    started = true;
    lastServerPingAt = Date.now();
    for (const eventName of ACTIVITY_EVENTS) {
      eventTarget.addEventListener(eventName, onActivity);
    }
    eventTarget.addEventListener("storage", onStorage);
    interval = setInterval(() => {
      if (countdown > 0 || checkingSession) return;
      if (
        isIdleWarningDue({
          lastServerPingAt: new Date(lastServerPingAt),
          timeoutMinutes: options.timeoutMinutes,
          countdownSeconds,
        })
      ) {
        updateCountdown(countdownSeconds);
        scheduleCountdownTick();
      }
    }, 1000);
  }

  function stop(): void {
    if (!started) return;
    started = false;
    checkSequence += 1;
    checkingSession = false;
    if (interval) {
      clearInterval(interval);
      interval = null;
    }
    clearCountdownTimer();
    countdown = 0;
    options.onCountdownChange(0);
    if (eventTarget) {
      for (const eventName of ACTIVITY_EVENTS) {
        eventTarget.removeEventListener(eventName, onActivity);
      }
      eventTarget.removeEventListener("storage", onStorage);
    }
  }

  async function staySignedIn(): Promise<void> {
    const active = await options.refreshSessionActivity().catch(() => false);
    if (!active) {
      await options.signOut();
      return;
    }
    checkSequence += 1;
    checkingSession = false;
    const now = Date.now();
    lastServerPingAt = now;
    clearCountdownTimer();
    updateCountdown(0);
    announceIdleActivity(now);
  }

  return { start, stop, staySignedIn };
}
