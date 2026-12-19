import { describe, expect, it, vi } from "vitest";

import {
  describeSchedulerLastRun,
  formatSchedulerLastRun,
  isSchedulerHealthy,
} from "./scheduler-status";

const NOW = new Date("2026-12-18T12:00:00.000Z").getTime();

describe("describeSchedulerLastRun", () => {
  it("reports never for missing or invalid timestamps", () => {
    expect(describeSchedulerLastRun(null, NOW)).toEqual({ key: "never" });
    expect(describeSchedulerLastRun("not-a-date", NOW)).toEqual({
      key: "never",
    });
  });

  it("reports recent runs with the appropriate bucket", () => {
    expect(describeSchedulerLastRun("2026-12-18T12:01:00.000Z", NOW)).toEqual({
      key: "justNow",
    });
    expect(describeSchedulerLastRun("2026-12-18T11:59:30.000Z", NOW)).toEqual({
      key: "lessThanMinute",
    });
    expect(describeSchedulerLastRun("2026-12-18T11:59:00.000Z", NOW)).toEqual({
      key: "minuteAgo",
    });
    expect(describeSchedulerLastRun("2026-12-18T11:57:00.000Z", NOW)).toEqual({
      key: "minutesAgo",
      count: 3,
    });
    expect(describeSchedulerLastRun("2026-12-18T11:00:00.000Z", NOW)).toEqual({
      key: "hourAgo",
    });
    expect(describeSchedulerLastRun("2026-12-18T09:00:00.000Z", NOW)).toEqual({
      key: "hoursAgo",
      count: 3,
    });
    expect(describeSchedulerLastRun("2026-12-17T12:00:00.000Z", NOW)).toEqual({
      key: "dayAgo",
    });
    expect(describeSchedulerLastRun("2026-12-15T12:00:00.000Z", NOW)).toEqual({
      key: "daysAgo",
      count: 3,
    });
  });
});

describe("formatSchedulerLastRun", () => {
  it("passes the count only for counted buckets", () => {
    const translate = vi.fn((key: string, values?: { count: number }) =>
      values ? `${key}:${values.count}` : key,
    );

    expect(
      formatSchedulerLastRun(
        "2026-12-18T11:57:00.000Z",
        translate as never,
        NOW,
      ),
    ).toBe("minutesAgo:3");
    expect(
      formatSchedulerLastRun(
        "2026-12-18T11:59:00.000Z",
        translate as never,
        NOW,
      ),
    ).toBe("minuteAgo");
  });
});

describe("isSchedulerHealthy", () => {
  it("requires the internal scheduler and a recent last run", () => {
    expect(isSchedulerHealthy(true, "2026-12-18T11:56:00.000Z", NOW)).toBe(
      true,
    );
    expect(isSchedulerHealthy(false, "2026-12-18T11:56:00.000Z", NOW)).toBe(
      false,
    );
    expect(isSchedulerHealthy(true, null, NOW)).toBe(false);
    expect(isSchedulerHealthy(true, "2026-12-18T11:30:00.000Z", NOW)).toBe(
      false,
    );
    expect(isSchedulerHealthy(true, "bad", NOW)).toBe(false);
    expect(isSchedulerHealthy(true, "2026-12-18T11:45:00.000Z", NOW)).toBe(
      true,
    );
    expect(isSchedulerHealthy(true, "2026-12-18T11:44:59.999Z", NOW)).toBe(
      false,
    );
    expect(isSchedulerHealthy(true, "2026-12-18T12:01:00.000Z", NOW)).toBe(
      true,
    );
  });
});
