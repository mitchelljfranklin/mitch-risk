import { describe, expect, it } from "vitest";

import { findingsReportQuerySchema } from "@/lib/schemas/reports";

describe("findingsReportQuerySchema", () => {
  it("accepts valid filters and normalises blanks", () => {
    expect(
      findingsReportQuerySchema.parse({
        status: "",
        severity: "CRITICAL",
        vendorId: " vendor-1 ",
      }),
    ).toEqual({
      status: undefined,
      severity: "CRITICAL",
      vendorId: "vendor-1",
    });
  });

  it("rejects unknown filter values", () => {
    expect(
      findingsReportQuerySchema.safeParse({ status: "INVALID" }).success,
    ).toBe(false);
    expect(
      findingsReportQuerySchema.safeParse({ severity: "SEVERE" }).success,
    ).toBe(false);
    expect(
      findingsReportQuerySchema.safeParse({ vendorId: "x".repeat(101) })
        .success,
    ).toBe(false);
  });
});
