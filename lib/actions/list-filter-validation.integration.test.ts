import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({
  requirePermission: vi.fn(async () => ({
    id: "list-filter-validation-actor",
    roleId: "list-filter-validation-role",
    permissions: ["assessments:view", "vendors:view"],
  })),
  getCurrentUser: vi.fn(async () => null),
}));

import { fetchAssessmentRowsAction } from "@/app/(internal)/assessments/actions";
import { fetchVendorsAction } from "@/app/(internal)/vendors/actions";
import { exportAssessmentsCsvAction } from "@/lib/actions/assessments";
import { exportVendorsPageCsvAction } from "@/lib/actions/vendors";
import { prisma } from "@/lib/prisma";

afterAll(async () => {
  await prisma.$disconnect();
});

describe("list and export action filter validation", () => {
  it("sanitises malformed assessment list inputs", async () => {
    const result = await fetchAssessmentRowsAction({
      query: 42,
      status: "BOGUS",
      vendorId: "v".repeat(101),
      from: "2026-02-31",
      sort: "sideways",
      page: "not-a-page",
      pageSize: "37",
    });

    expect(result.page).toBe(1);
    expect(result.pageSize).toBe(10);
    expect(Array.isArray(result.rows)).toBe(true);
  });

  it("sanitises malformed vendor list inputs", async () => {
    const result = await fetchVendorsAction(null);

    expect(result.page).toBe(1);
    expect(result.pageSize).toBe(10);
    expect(Array.isArray(result.vendors)).toBe(true);
  });

  it("sanitises malformed assessment export inputs", async () => {
    const csv = await exportAssessmentsCsvAction({
      status: "BOGUS",
      from: "2026-02-31",
      vendorId: "v".repeat(101),
    });

    expect(typeof csv).toBe("string");
    expect(csv.length).toBeGreaterThan(0);
  });

  it("sanitises malformed vendor export inputs", async () => {
    const csv = await exportVendorsPageCsvAction({
      query: 123,
      tier: "EXTREME",
      sort: "__proto__",
      page: "bad",
      pageSize: "37",
    });

    expect(typeof csv).toBe("string");
    expect(csv.length).toBeGreaterThan(0);
  });
});
