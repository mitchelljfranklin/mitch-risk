import { describe, expect, it } from "vitest";

import {
  addUtcDays,
  addUtcMonthsClamped,
  defaultDueDateInput,
  endOfUtcDay,
  formatUtcDateInput,
  utcDayStartOf,
} from "@/lib/calendar-dates";

describe("UTC calendar date helpers", () => {
  it("builds day windows and default due dates on the UTC calendar", () => {
    const now = new Date("2026-01-31T23:30:00.000Z");
    expect(utcDayStartOf(now).toISOString()).toBe("2026-01-31T00:00:00.000Z");
    expect(defaultDueDateInput(now, 21)).toBe("2026-02-21");
    expect(formatUtcDateInput(addUtcDays(utcDayStartOf(now), 1))).toBe(
      "2026-02-01",
    );
    expect(endOfUtcDay(utcDayStartOf(now)).toISOString()).toBe(
      "2026-01-31T23:59:59.999Z",
    );
  });

  it("clamps month-end recurrence dates in UTC", () => {
    expect(
      addUtcMonthsClamped(
        new Date("2026-01-31T15:00:00.000Z"),
        3,
      ).toISOString(),
    ).toBe("2026-04-30T00:00:00.000Z");
    expect(
      addUtcMonthsClamped(
        new Date("2026-08-31T00:00:00.000Z"),
        3,
      ).toISOString(),
    ).toBe("2026-11-30T00:00:00.000Z");
    expect(
      addUtcMonthsClamped(
        new Date("2028-02-29T00:00:00.000Z"),
        12,
      ).toISOString(),
    ).toBe("2029-02-28T00:00:00.000Z");
    expect(
      addUtcMonthsClamped(
        new Date("2026-01-31T00:00:00.000Z"),
        12,
      ).toISOString(),
    ).toBe("2027-01-31T00:00:00.000Z");
  });
});
