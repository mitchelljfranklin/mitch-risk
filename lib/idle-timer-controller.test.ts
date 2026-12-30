import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { IDLE_ACTIVITY_STORAGE_KEY } from "@/lib/idle-activity";
import { createIdleTimerController } from "@/lib/idle-timer-controller";

class FakeEventTarget {
  listeners = new Map<string, Set<EventListener>>();

  addEventListener(type: string, listener: EventListener): void {
    const existing = this.listeners.get(type) ?? new Set();
    existing.add(listener);
    this.listeners.set(type, existing);
  }

  removeEventListener(type: string, listener: EventListener): void {
    this.listeners.get(type)?.delete(listener);
  }

  dispatch(type: string, event: Record<string, unknown>): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event as unknown as Event);
    }
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-01-01T12:00:00.000Z"));
  vi.stubGlobal("window", { localStorage: { setItem: vi.fn() } });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("idle timer controller", () => {
  it("resets the countdown when another tab announces newer activity", async () => {
    const target = new FakeEventTarget();
    const counts: number[] = [];
    const controller = createIdleTimerController({
      timeoutMinutes: 2,
      countdownSeconds: 60,
      onCountdownChange: (countdown) => counts.push(countdown),
      refreshSessionActivity: vi.fn(async () => true),
      signOut: vi.fn(async () => undefined),
      eventTarget: target,
    });
    controller.start();

    await vi.advanceTimersByTimeAsync(60_000);
    expect(counts.at(-1)).toBe(60);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(counts.at(-1)).toBe(58);

    target.dispatch("storage", {
      key: IDLE_ACTIVITY_STORAGE_KEY,
      newValue: String(Date.now()),
    });
    expect(counts.at(-1)).toBe(0);

    await vi.advanceTimersByTimeAsync(5_000);
    expect(counts.at(-1)).toBe(0);
    controller.stop();
  });

  it("ignores unrelated or stale storage events", async () => {
    const target = new FakeEventTarget();
    const counts: number[] = [];
    const controller = createIdleTimerController({
      timeoutMinutes: 2,
      countdownSeconds: 60,
      onCountdownChange: (countdown) => counts.push(countdown),
      refreshSessionActivity: vi.fn(async () => true),
      signOut: vi.fn(async () => undefined),
      eventTarget: target,
    });
    controller.start();

    await vi.advanceTimersByTimeAsync(60_000);
    expect(counts.at(-1)).toBe(60);

    target.dispatch("storage", {
      key: "other-key",
      newValue: String(Date.now()),
    });
    target.dispatch("storage", {
      key: IDLE_ACTIVITY_STORAGE_KEY,
      newValue: String(Date.now() - 60_000),
    });
    expect(counts.at(-1)).toBe(60);
    controller.stop();
  });

  it("signs out at countdown zero without refreshing server activity", async () => {
    const refresh = vi.fn(async () => true);
    const signOut = vi.fn(async () => undefined);
    const counts: number[] = [];
    const controller = createIdleTimerController({
      timeoutMinutes: 1,
      countdownSeconds: 2,
      onCountdownChange: (countdown) => counts.push(countdown),
      refreshSessionActivity: refresh,
      signOut,
      eventTarget: new FakeEventTarget(),
    });
    controller.start();
    await vi.advanceTimersByTimeAsync(59_000);
    expect(counts.at(-1)).toBe(1);
    expect(refresh).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1_000);
    await vi.advanceTimersByTimeAsync(0);
    expect(counts.at(-1)).toBe(0);
    expect(refresh).not.toHaveBeenCalled();
    expect(signOut).toHaveBeenCalledTimes(1);
    controller.stop();
  });

  it("resets the countdown and removes listeners when stopped", async () => {
    const target = new FakeEventTarget();
    const counts: number[] = [];
    const controller = createIdleTimerController({
      timeoutMinutes: 2,
      countdownSeconds: 60,
      onCountdownChange: (countdown) => counts.push(countdown),
      refreshSessionActivity: vi.fn(async () => true),
      signOut: vi.fn(async () => undefined),
      eventTarget: target,
    });
    controller.start();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(counts.at(-1)).toBe(60);

    controller.stop();
    expect(counts.at(-1)).toBe(0);
    expect(target.listeners.get("storage")?.size ?? 0).toBe(0);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(counts.at(-1)).toBe(0);
  });

  it("stays signed in only after server revalidation succeeds", async () => {
    const refresh = vi.fn(async () => true);
    const signOut = vi.fn(async () => undefined);
    const counts: number[] = [];
    const controller = createIdleTimerController({
      timeoutMinutes: 1,
      countdownSeconds: 2,
      onCountdownChange: (countdown) => counts.push(countdown),
      refreshSessionActivity: refresh,
      signOut,
      eventTarget: new FakeEventTarget(),
    });
    controller.start();
    await vi.advanceTimersByTimeAsync(59_000);
    expect(counts.at(-1)).toBe(1);

    await controller.staySignedIn();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(signOut).not.toHaveBeenCalled();
    expect(counts.at(-1)).toBe(0);
    controller.stop();
  });
});
