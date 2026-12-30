import { describe, expect, it } from "vitest";

import { createSerialTaskQueue } from "@/lib/serial-task-queue";

describe("createSerialTaskQueue", () => {
  it("starts each task only after the previous task settles", async () => {
    const enqueue = createSerialTaskQueue();
    const events: string[] = [];
    let releaseFirst: (() => void) | undefined;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    const first = enqueue(async () => {
      events.push("first-start");
      await firstGate;
      events.push("first-end");
      return "first";
    });
    const second = enqueue(async () => {
      events.push("second-start");
      return "second";
    });

    await Promise.resolve();
    expect(events).toEqual(["first-start"]);
    releaseFirst!();
    await expect(Promise.all([first, second])).resolves.toEqual([
      "first",
      "second",
    ]);
    expect(events).toEqual(["first-start", "first-end", "second-start"]);
  });

  it("continues with later tasks after a failure", async () => {
    const enqueue = createSerialTaskQueue();
    const first = enqueue(async () => {
      throw new Error("first failed");
    });
    const second = enqueue(async () => "second succeeded");

    await expect(first).rejects.toThrow("first failed");
    await expect(second).resolves.toBe("second succeeded");
  });
});
