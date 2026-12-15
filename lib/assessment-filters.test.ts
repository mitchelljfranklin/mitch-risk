import { describe, expect, it } from "vitest";

import {
  buildAssessmentFilters,
  resolveAssessmentScope,
  resolveAssessmentSort,
} from "@/lib/assessment-filters";

describe("resolveAssessmentScope", () => {
  it("accepts the supported scopes", () => {
    expect(resolveAssessmentScope("all")).toBe("all");
    expect(resolveAssessmentScope("mine")).toBe("mine");
    expect(resolveAssessmentScope("overdue")).toBe("overdue");
  });

  it("maps the legacy overdue flag and falls back to all", () => {
    expect(resolveAssessmentScope(undefined, "1")).toBe("overdue");
    expect(resolveAssessmentScope(undefined, "on")).toBe("overdue");
    expect(resolveAssessmentScope(undefined, true)).toBe("overdue");
    expect(resolveAssessmentScope(undefined, "0")).toBe("all");
    expect(resolveAssessmentScope("unknown")).toBe("all");
  });
});

describe("resolveAssessmentSort", () => {
  it("keeps supported sorts and falls back to created", () => {
    expect(resolveAssessmentSort("vendor-desc")).toBe("vendor-desc");
    expect(resolveAssessmentSort("due-asc")).toBe("due-asc");
    expect(resolveAssessmentSort("not-a-sort")).toBe("created");
    expect(resolveAssessmentSort(undefined)).toBe("created");
  });
});

describe("buildAssessmentFilters", () => {
  it("resolves mine against the current user", () => {
    const filters = buildAssessmentFilters({ scope: "mine" }, "user-1");
    expect(filters.reviewerId).toBe("user-1");
    expect(filters.overdue).toBe(false);
  });

  it("resolves overdue without a reviewer", () => {
    const filters = buildAssessmentFilters({ scope: "overdue" }, "user-1");
    expect(filters.reviewerId).toBeUndefined();
    expect(filters.overdue).toBe(true);
  });

  it("keeps valid status and dates", () => {
    const filters = buildAssessmentFilters(
      {
        status: "COMPLETED",
        from: "2026-01-02",
        to: "2026-02-03",
      },
      "user-1",
    );
    expect(filters.status).toBe("COMPLETED");
    expect(filters.fromDate).toBe("2026-01-02");
    expect(filters.toDate).toBe("2026-02-03");
  });

  it("drops malformed status and dates", () => {
    const filters = buildAssessmentFilters(
      {
        status: "NOT_A_STATUS",
        from: "2026-02-31",
        to: "not-a-date",
      },
      "user-1",
    );
    expect(filters.status).toBeUndefined();
    expect(filters.fromDate).toBeUndefined();
    expect(filters.toDate).toBeUndefined();
  });

  it("drops inherited object property names used as statuses", () => {
    for (const status of ["toString", "constructor", "__proto__"]) {
      const filters = buildAssessmentFilters({ status }, "user-1");
      expect(filters.status).toBeUndefined();
    }
  });

  it("defaults to the newest-first sort and no scope filters", () => {
    const filters = buildAssessmentFilters({}, "user-1");
    expect(filters.sort).toBe("created");
    expect(filters.reviewerId).toBeUndefined();
    expect(filters.overdue).toBe(false);
    expect(filters.query).toBeUndefined();
  });

  it("drops the vendor filter when the caller lacks vendors:view", () => {
    const filters = buildAssessmentFilters({ vendorId: "vendor-1" }, "user-1", {
      canViewVendors: false,
    });
    expect(filters.vendorId).toBeUndefined();
  });
});
