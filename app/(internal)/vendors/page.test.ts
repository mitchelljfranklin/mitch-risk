import { isValidElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  permissions: [] as string[],
  cookies: vi.fn(),
  getTranslations: vi.fn(),
  listVendors: vi.fn(),
  getVendorListStats: vi.fn(),
  countAllVendors: vi.fn(),
  getFindingSummary: vi.fn(),
  getOpenFindingsSummaryByVendor: vi.fn(),
  getScoringSettings: vi.fn(),
}));

vi.mock("next/headers", () => ({ cookies: mocks.cookies }));
vi.mock("next-intl/server", () => ({
  getTranslations: mocks.getTranslations,
}));
vi.mock("@/lib/auth", () => ({
  requirePermission: vi.fn(async () => ({
    id: "vendors-actor",
    roleId: "vendors-role",
    permissions: mocks.permissions,
  })),
}));
vi.mock("@/lib/db/vendors", () => ({
  listVendors: mocks.listVendors,
  getVendorListStats: mocks.getVendorListStats,
  countAllVendors: mocks.countAllVendors,
}));
vi.mock("@/lib/db/findings", () => ({
  getFindingSummary: mocks.getFindingSummary,
  getOpenFindingsSummaryByVendor: mocks.getOpenFindingsSummaryByVendor,
}));
vi.mock("@/lib/settings", () => ({
  getScoringSettings: mocks.getScoringSettings,
}));
vi.mock("./vendors-list", () => ({
  VendorsList: () => null,
}));

import { StatCard } from "@/components/stat-card";
import { VendorsList } from "./vendors-list";
import VendorsPage from "./page";

function collectElements(
  node: ReactNode,
  predicate: (element: ReactElement) => boolean,
  results: ReactElement[] = [],
): ReactElement[] {
  if (Array.isArray(node)) {
    for (const child of node) {
      collectElements(child, predicate, results);
    }
    return results;
  }
  if (!isValidElement(node)) {
    return results;
  }
  if (predicate(node)) {
    results.push(node);
  }
  const children = (node.props as { children?: ReactNode }).children;
  if (children !== undefined) {
    collectElements(children, predicate, results);
  }
  return results;
}

const vendorFixture = {
  id: "vendor-1",
  name: "Acme",
  contactEmail: "security@acme.example",
  tier: "HIGH",
  overallScore: 0.8,
  tags: ["cloud"],
  lastAssessedAt: new Date("2026-01-02T00:00:00.000Z"),
  owner: { email: "owner@example.test" },
  _count: { assessments: 4 },
};

function createListResult() {
  return {
    vendors: [vendorFixture],
    totalCount: 5,
    page: 1,
    pageSize: 25,
  };
}

describe("VendorsPage assessment-data gating", () => {
  beforeEach(() => {
    mocks.permissions = ["vendors:view"];
    for (const mock of Object.values(mocks)) {
      if (typeof mock === "function" && "mockReset" in mock) {
        mock.mockReset();
      }
    }
    mocks.cookies.mockResolvedValue({ get: () => undefined });
    mocks.getTranslations.mockImplementation(async () =>
      Object.assign((key: string) => key, { has: () => false }),
    );
    mocks.listVendors.mockResolvedValue(createListResult());
    mocks.countAllVendors.mockResolvedValue(5);
    mocks.getScoringSettings.mockResolvedValue({
      ragThresholds: { green: 0.85, amber: 0.6 },
    });
    mocks.getOpenFindingsSummaryByVendor.mockResolvedValue({});
  });

  it("hides assessment stats, score fields, and assessment sorts without assessments:view", async () => {
    const page = await VendorsPage({
      searchParams: Promise.resolve({ sort: "score-desc" }),
    });
    const statCards = collectElements(
      page,
      (element) => element.type === StatCard,
    );
    expect(
      statCards.map((card) => (card.props as { label: string }).label),
    ).toEqual(["totalVendors"]);
    expect(statCards[0]?.props).toMatchObject({ value: 5, note: undefined });

    const listElements = collectElements(
      page,
      (element) => element.type === VendorsList,
    );
    expect(listElements).toHaveLength(1);
    const listProps = listElements[0]?.props as {
      canViewAssessments: boolean;
      initialFilters: { sort: string };
      initialResult: { vendors: Record<string, unknown>[] };
    };
    expect(listProps.canViewAssessments).toBe(false);
    expect(listProps.initialFilters.sort).toBe("name");
    expect(listProps.initialResult.vendors[0]).toMatchObject({
      overallScore: null,
      lastAssessedAt: null,
      assessmentCount: 0,
    });
    expect(mocks.listVendors).toHaveBeenCalledWith(
      expect.objectContaining({ sort: "name" }),
    );
    expect(mocks.getVendorListStats).not.toHaveBeenCalled();
    expect(mocks.getFindingSummary).not.toHaveBeenCalled();
  });

  it("shows assessment stats and preserves assessment sorting with assessments:view", async () => {
    mocks.permissions = ["vendors:view", "assessments:view"];
    mocks.getVendorListStats.mockResolvedValue({
      totalVendors: 5,
      assessedVendors: 3,
      neverAssessedVendors: 2,
      vendorsAddedThisQuarter: 1,
      averageScorePercent: null,
      averageScoreQuarterDeltaPoints: null,
    });
    mocks.getFindingSummary.mockResolvedValue({
      open: 2,
      remediated: 0,
      riskAccepted: 0,
      openBySeverity: { CRITICAL: 1, HIGH: 1, MEDIUM: 0, LOW: 0 },
    });

    const page = await VendorsPage({
      searchParams: Promise.resolve({ sort: "score-desc" }),
    });
    const statCards = collectElements(
      page,
      (element) => element.type === StatCard,
    );
    expect(
      statCards.map((card) => (card.props as { label: string }).label),
    ).toEqual(["totalVendors", "assessed", "averageScore", "openFindings"]);
    expect(
      statCards.map(
        (card) => (card.props as { value: number | string | null }).value,
      ),
    ).toEqual([5, 3, null, 2]);

    const listElements = collectElements(
      page,
      (element) => element.type === VendorsList,
    );
    const listProps = listElements[0]?.props as {
      canViewAssessments: boolean;
      initialFilters: { sort: string };
      initialResult: { vendors: Record<string, unknown>[] };
    };
    expect(listProps.canViewAssessments).toBe(true);
    expect(listProps.initialFilters.sort).toBe("score-desc");
    expect(listProps.initialResult.vendors[0]).toMatchObject({
      overallScore: 0.8,
      lastAssessedAt: "2026-01-02T00:00:00.000Z",
      assessmentCount: 4,
    });
    expect(mocks.listVendors).toHaveBeenCalledWith(
      expect.objectContaining({ sort: "score-desc" }),
    );
    expect(mocks.getVendorListStats).toHaveBeenCalledTimes(1);
    expect(mocks.getFindingSummary).toHaveBeenCalledTimes(1);
  });
});
