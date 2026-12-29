import { describe, expect, it } from "vitest";

import {
  invalidEmailList,
  isBoardPackDue,
  parseEmailList,
} from "@/lib/report-schedule";

describe("report schedule helpers", () => {
  it("parses, trims, and de-duplicates recipients", () => {
    expect(
      parseEmailList("a@example.com; B@example.com,\n a@example.com ; "),
    ).toEqual(["a@example.com", "B@example.com"]);
  });

  it("reports invalid email addresses", () => {
    expect(
      invalidEmailList(["ok@example.com", "not-an-email", "also@bad"]),
    ).toEqual(["not-an-email", "also@bad"]);
  });

  it("is due on the configured weekly or monthly UTC day", () => {
    const weekly = {
      enabled: true,
      recipients: "board@example.com",
      frequency: "weekly" as const,
      dayOfWeek: 1,
      dayOfMonth: 1,
    };
    // 2026-01-05 is a Monday.
    expect(isBoardPackDue(weekly, new Date("2026-01-05T08:00:00Z"), "")).toBe(
      true,
    );
    expect(
      isBoardPackDue(weekly, new Date("2026-01-05T08:00:00Z"), "2026-01-05"),
    ).toBe(false);
    expect(isBoardPackDue(weekly, new Date("2026-01-06T08:00:00Z"), "")).toBe(
      false,
    );

    const monthly = {
      ...weekly,
      frequency: "monthly" as const,
      dayOfMonth: 15,
    };
    expect(isBoardPackDue(monthly, new Date("2026-01-15T23:00:00Z"), "")).toBe(
      true,
    );
    expect(isBoardPackDue(monthly, new Date("2026-01-16T00:00:00Z"), "")).toBe(
      false,
    );
  });

  it("clamps monthly days 29-31 to the last day of shorter months", () => {
    const monthEnd = {
      enabled: true,
      recipients: "board@example.com",
      frequency: "monthly" as const,
      dayOfWeek: 1,
      dayOfMonth: 31,
    };
    expect(isBoardPackDue(monthEnd, new Date("2026-01-31T08:00:00Z"), "")).toBe(
      true,
    );
    expect(isBoardPackDue(monthEnd, new Date("2026-02-27T08:00:00Z"), "")).toBe(
      false,
    );
    expect(isBoardPackDue(monthEnd, new Date("2026-02-28T08:00:00Z"), "")).toBe(
      true,
    );
    expect(isBoardPackDue(monthEnd, new Date("2026-04-29T08:00:00Z"), "")).toBe(
      false,
    );
    expect(isBoardPackDue(monthEnd, new Date("2026-04-30T08:00:00Z"), "")).toBe(
      true,
    );

    const leapFebruary = {
      ...monthEnd,
      dayOfMonth: 29,
    };
    expect(
      isBoardPackDue(leapFebruary, new Date("2028-02-28T08:00:00Z"), ""),
    ).toBe(false);
    expect(
      isBoardPackDue(leapFebruary, new Date("2028-02-29T08:00:00Z"), ""),
    ).toBe(true);
    expect(
      isBoardPackDue(leapFebruary, new Date("2026-02-28T08:00:00Z"), ""),
    ).toBe(true);
  });

  it("is never due when disabled or without recipients", () => {
    const base = {
      enabled: true,
      recipients: "board@example.com",
      frequency: "monthly" as const,
      dayOfWeek: 1,
      dayOfMonth: 15,
    };
    const dueDate = new Date("2026-01-15T08:00:00Z");
    expect(isBoardPackDue({ ...base, enabled: false }, dueDate, "")).toBe(
      false,
    );
    expect(isBoardPackDue({ ...base, recipients: " " }, dueDate, "")).toBe(
      false,
    );
  });
});
