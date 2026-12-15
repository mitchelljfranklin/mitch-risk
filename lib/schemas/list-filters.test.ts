import { describe, expect, it } from "vitest";

import { parseFilterDate } from "@/lib/filter-values";
import {
  parseAuditLogFilters,
  parseEmailLogFilters,
  parseRegisterFilters,
} from "@/lib/schemas/list-filters";

describe("parseFilterDate", () => {
  it("accepts calendar dates and ISO datetimes", () => {
    expect(parseFilterDate("2026-06-01")?.toISOString()).toBe(
      "2026-06-01T00:00:00.000Z",
    );
    expect(parseFilterDate("2026-06-01T12:30:00.000Z")?.toISOString()).toBe(
      "2026-06-01T12:30:00.000Z",
    );
  });

  it("rejects invalid and rolled-over dates", () => {
    expect(parseFilterDate(undefined)).toBeUndefined();
    expect(parseFilterDate("")).toBeUndefined();
    expect(parseFilterDate("not-a-date")).toBeUndefined();
    expect(parseFilterDate("2026-02-31")).toBeUndefined();
    expect(parseFilterDate("2026-02-31T12:00:00Z")).toBeUndefined();
  });
});

describe("parseAuditLogFilters", () => {
  it("drops malformed dates and clamps pages and page sizes", () => {
    const parsed = parseAuditLogFilters({
      action: "x".repeat(101),
      userId: " user-1 ",
      fromDate: "2026-02-31",
      toDate: "2026-06-01",
      page: "999999999",
      pageSize: "37",
    });

    expect(parsed.action).toBe("");
    expect(parsed.userId).toBe("user-1");
    expect(parsed.fromDate).toBe("");
    expect(parsed.toDate).toBe("2026-06-01");
    expect(parsed.page).toBe(10_000);
    expect(parsed.pageSize).toBe(10);
  });

  it("falls back safely for non-object input", () => {
    const parsed = parseAuditLogFilters(null);
    expect(parsed.page).toBe(1);
    expect(parsed.pageSize).toBe(10);
    expect(parsed.fromDate).toBe("");
  });
});

describe("parseEmailLogFilters", () => {
  it("keeps supported enums and rejects unknown ones", () => {
    const valid = parseEmailLogFilters({
      status: "FAILED",
      type: "EXPIRY",
      recipient: "  ops@example.com  ",
      page: 2,
      pageSize: 25,
    });
    expect(valid.status).toBe("FAILED");
    expect(valid.type).toBe("EXPIRY");
    expect(valid.recipient).toBe("ops@example.com");
    expect(valid.page).toBe(2);
    expect(valid.pageSize).toBe(25);

    const invalid = parseEmailLogFilters({
      status: "BOGUS",
      type: "BOGUS",
      fromDate: "bad",
      page: -4,
      pageSize: 500,
    });
    expect(invalid.status).toBe("");
    expect(invalid.type).toBe("");
    expect(invalid.fromDate).toBe("");
    expect(invalid.page).toBe(1);
    expect(invalid.pageSize).toBe(10);
  });
});

describe("parseRegisterFilters", () => {
  it("keeps valid finding filters and clears status outside responsibility mode", () => {
    const parsed = parseRegisterFilters({
      status: "OPEN",
      severity: "HIGH",
      vendorId: " vendor-1 ",
      sort: "severity",
      responsibility: "",
      responsibilityStatus: "COMPLETED",
    });

    expect(parsed).toEqual({
      status: "OPEN",
      severity: "HIGH",
      vendorId: "vendor-1",
      sort: "severity",
      responsibility: "",
      responsibilityStatus: "",
    });
  });

  it("falls back for unknown values and keeps valid responsibility status", () => {
    const invalid = parseRegisterFilters({
      status: "toString",
      severity: "EXTREME",
      sort: "sideways",
      responsibility: "2",
      responsibilityStatus: "IN_PROGRESS",
    });
    expect(invalid).toEqual({
      status: "",
      severity: "",
      vendorId: "",
      sort: "priority",
      responsibility: "",
      responsibilityStatus: "",
    });

    const responsibility = parseRegisterFilters({
      responsibility: "1",
      responsibilityStatus: "IN_PROGRESS",
    });
    expect(responsibility.responsibilityStatus).toBe("IN_PROGRESS");

    const badResponsibilityStatus = parseRegisterFilters({
      responsibility: "1",
      responsibilityStatus: "BOGUS",
    });
    expect(badResponsibilityStatus.responsibilityStatus).toBe("");
  });
});
