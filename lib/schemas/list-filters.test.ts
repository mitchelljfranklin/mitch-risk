import { describe, expect, it } from "vitest";

import { parseFilterDate } from "@/lib/filter-values";
import {
  parseAssessmentApiFilters,
  parseAssessmentFilterInput,
  parseAssessmentListFilters,
  parseAuditLogApiFilters,
  parseAuditLogFilters,
  parseEmailLogFilters,
  parseRegisterFilters,
  parseVendorAssessmentsApiFilters,
  parseVendorListFilters,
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

describe("parseAuditLogApiFilters", () => {
  it("preserves valid arbitrary API page sizes and clamps the maximum", () => {
    expect(
      parseAuditLogApiFilters({
        action: "LOGIN",
        page: "3",
        pageSize: "37",
      }),
    ).toMatchObject({
      action: "LOGIN",
      page: 3,
      pageSize: 37,
    });
    expect(parseAuditLogApiFilters({ pageSize: "500" }).pageSize).toBe(100);
    expect(parseAuditLogApiFilters(null).pageSize).toBe(10);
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
    expect(parseEmailLogFilters({ status: "RETRYING" }).status).toBe(
      "RETRYING",
    );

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

  it("sanitises overlong recipients consistently", () => {
    const parsed = parseEmailLogFilters({
      recipient: "x".repeat(201),
    });
    expect(parsed.recipient).toBe("");
  });
});

describe("parseAssessmentFilterInput", () => {
  it("sanitises malformed values and falls back safely for non-objects", () => {
    const parsed = parseAssessmentFilterInput({
      query: "x".repeat(201),
      status: "BOGUS",
      vendorId: "v".repeat(101),
      from: "2026-02-31",
      to: "2026-06-01",
      scope: "sideways",
      sort: "sideways",
    });

    expect(parsed).toEqual({
      query: undefined,
      status: undefined,
      vendorId: undefined,
      from: undefined,
      to: "2026-06-01",
      scope: "all",
      sort: "created",
    });

    expect(parseAssessmentFilterInput(null)).toEqual({
      query: undefined,
      status: undefined,
      vendorId: undefined,
      from: undefined,
      to: undefined,
      scope: "all",
      sort: "created",
    });
  });

  it("keeps valid assessment filter values", () => {
    expect(
      parseAssessmentFilterInput({
        query: "  Security  ",
        status: "IN_PROGRESS",
        vendorId: "  vendor-1  ",
        from: "2026-01-01",
        to: "2026-01-31",
        scope: "overdue",
        sort: "due-asc",
      }),
    ).toEqual({
      query: "Security",
      status: "IN_PROGRESS",
      vendorId: "vendor-1",
      from: "2026-01-01",
      to: "2026-01-31",
      scope: "overdue",
      sort: "due-asc",
    });
  });
});

describe("parseAssessmentListFilters", () => {
  it("clamps page and page size for internal list actions", () => {
    const parsed = parseAssessmentListFilters({
      page: "999999999",
      pageSize: "37",
    });
    expect(parsed.page).toBe(10_000);
    expect(parsed.pageSize).toBe(10);
    expect(parseAssessmentListFilters(null).page).toBe(1);
  });
});

describe("parseAssessmentApiFilters", () => {
  it("sanitises status, dates, vendor id, and paging for the public API", () => {
    const parsed = parseAssessmentApiFilters({
      query: "  audit  ",
      status: "BOGUS",
      vendorId: "x".repeat(101),
      fromDate: "not-a-date",
      toDate: "2026-06-01",
      overdue: "true",
      page: "999999999",
    });

    expect(parsed).toEqual({
      query: "audit",
      status: undefined,
      vendorId: undefined,
      fromDate: undefined,
      toDate: "2026-06-01",
      overdue: true,
      page: 10_000,
      pageSize: 25,
    });
    expect(parseAssessmentApiFilters(null)).toEqual({
      query: undefined,
      status: undefined,
      vendorId: undefined,
      fromDate: undefined,
      toDate: undefined,
      overdue: undefined,
      page: 1,
      pageSize: 25,
    });
    expect(parseAssessmentApiFilters({ pageSize: "5000" }).pageSize).toBe(1000);
  });
});

describe("parseVendorAssessmentsApiFilters", () => {
  it("sanitises vendor assessment status and page", () => {
    expect(
      parseVendorAssessmentsApiFilters({
        status: "UNDER_REVIEW",
        page: "2",
      }),
    ).toEqual({ status: "UNDER_REVIEW", page: 2, pageSize: 25 });
    expect(
      parseVendorAssessmentsApiFilters({ status: "BOGUS", page: "-3" }),
    ).toEqual({ status: undefined, page: 1, pageSize: 25 });
  });
});

describe("parseVendorListFilters", () => {
  it("sanitises vendor list values and falls back safely", () => {
    const parsed = parseVendorListFilters({
      query: "  acme  ",
      tier: "HIGH",
      sort: "score-desc",
      pageSize: "25",
      page: "2",
    });
    expect(parsed).toEqual({
      query: "acme",
      tier: "HIGH",
      sort: "score-desc",
      pageSize: 25,
      page: 2,
    });

    const invalid = parseVendorListFilters({
      query: 123,
      tier: "EXTREME",
      sort: "__proto__",
      pageSize: "37",
      page: "nope",
    });
    expect(invalid).toEqual({
      query: "",
      tier: "",
      sort: "name",
      pageSize: 10,
      page: 1,
    });
    expect(parseVendorListFilters(null)).toEqual({
      query: "",
      tier: "",
      sort: "name",
      pageSize: 10,
      page: 1,
    });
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
