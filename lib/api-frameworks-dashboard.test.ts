/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it, vi } from "vitest";

import { PERMISSIONS } from "@/lib/permissions";

const storageMocks = vi.hoisted(() => ({ delete: vi.fn() }));

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/api-auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api-auth")>();
  return { ...actual, authenticateRequest: vi.fn() };
});

vi.mock("@/lib/db/frameworks", () => ({
  listFrameworks: vi.fn(),
  getFramework: vi.fn(),
  listControls: vi.fn(),
  deleteFrameworkWithResponsibilityCleanup: vi.fn(),
  getMappedControlCountForFramework: vi.fn(),
}));
vi.mock("@/lib/api-audit", () => ({ logApiAudit: vi.fn() }));
vi.mock("@/lib/storage", () => ({
  storage: { delete: storageMocks.delete },
}));

vi.mock("@/lib/db/compliance", () => ({
  getDashboardData: vi.fn(),
}));

vi.mock("@/lib/db/customer-responsibility", () => ({
  getPortfolioResponsibilitySummary: vi.fn().mockResolvedValue(null),
}));

import { type AuthResult, authenticateRequest } from "@/lib/api-auth";
import { GET as frameworksListHandler } from "@/app/api/v1/frameworks/route";
import {
  GET as frameworkDetailHandler,
  DELETE as frameworkDeleteHandler,
} from "@/app/api/v1/frameworks/[frameworkId]/route";
import { GET as dashboardHandler } from "@/app/api/v1/dashboard/route";
import {
  listFrameworks,
  getFramework,
  listControls,
  deleteFrameworkWithResponsibilityCleanup,
  getMappedControlCountForFramework,
} from "@/lib/db/frameworks";
import { getDashboardData } from "@/lib/db/compliance";
import { AUDIT_ACTIONS } from "@/lib/db/audit";
import { logApiAudit } from "@/lib/api-audit";

const mockedAuth = vi.mocked(authenticateRequest);
const mockedList = vi.mocked(listFrameworks);
const mockedGet = vi.mocked(getFramework);
const mockedControls = vi.mocked(listControls);
const mockedDelete = vi.mocked(deleteFrameworkWithResponsibilityCleanup);
const mockedMappedCount = vi.mocked(getMappedControlCountForFramework);
const mockedDashboard = vi.mocked(getDashboardData);
const mockedLogApiAudit = vi.mocked(logApiAudit);

function auth(permissions: string[]): AuthResult {
  return { userId: "user-1", roleId: "role-1", permissions, method: "session" };
}

describe("GET /v1/frameworks", () => {
  it("returns 401 when unauthenticated", async () => {
    mockedAuth.mockResolvedValueOnce(null);
    const response = await frameworksListHandler(
      new Request("http://localhost/api/v1/frameworks"),
    );
    expect(response.status).toBe(401);
  });

  it("returns 403 without frameworks:view", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.VENDORS_VIEW]));
    const response = await frameworksListHandler(
      new Request("http://localhost/api/v1/frameworks"),
    );
    expect(response.status).toBe(403);
  });

  it("returns framework list", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.FRAMEWORKS_VIEW]));
    mockedList.mockResolvedValueOnce([
      {
        id: "f1",
        name: "ISO 27001",
        version: "2022",
        description: "Standard",
        _count: { controls: 93 },
      } as any,
    ]);
    const response = await frameworksListHandler(
      new Request("http://localhost/api/v1/frameworks"),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body[0].name).toBe("ISO 27001");
    expect(body[0].controlCount).toBe(93);
  });
});

describe("GET /v1/frameworks/{frameworkId}", () => {
  it("returns 404 when not found", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.FRAMEWORKS_VIEW]));
    mockedGet.mockResolvedValueOnce(null);
    const response = await frameworkDetailHandler(
      new Request("http://localhost/api/v1/frameworks/f1"),
      { params: Promise.resolve({ frameworkId: "f1" }) },
    );
    expect(response.status).toBe(404);
  });

  it("returns framework with controls", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.FRAMEWORKS_VIEW]));
    mockedGet.mockResolvedValueOnce({
      id: "f1",
      name: "ISO 27001",
      version: "2022",
      description: "Standard",
    } as any);
    mockedControls.mockResolvedValueOnce([
      {
        id: "c1",
        domain: "A",
        code: "A.5.1",
        title: "Policies",
        guidance: "Maintain...",
        order: 1,
        isSharedResponsibility: true,
      } as any,
    ]);
    const response = await frameworkDetailHandler(
      new Request("http://localhost/api/v1/frameworks/f1"),
      { params: Promise.resolve({ frameworkId: "f1" }) },
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.controls.length).toBe(1);
    expect(body.controls[0].code).toBe("A.5.1");
    expect(body.controls[0].isSharedResponsibility).toBe(true);
  });
});

describe("DELETE /v1/frameworks/{frameworkId}", () => {
  it("returns 409 when controls are mapped", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.FRAMEWORKS_DELETE]));
    mockedGet.mockResolvedValueOnce({ id: "f1" } as any);
    mockedMappedCount.mockResolvedValueOnce(2);

    const response = await frameworkDeleteHandler(
      new Request("http://localhost/api/v1/frameworks/f1", {
        method: "DELETE",
      }),
      { params: Promise.resolve({ frameworkId: "f1" }) },
    );

    expect(response.status).toBe(409);
    expect(mockedDelete).not.toHaveBeenCalled();
  });

  it("deletes and audits when no controls are mapped", async () => {
    storageMocks.delete.mockReset();
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.FRAMEWORKS_DELETE]));
    mockedGet.mockResolvedValueOnce({ id: "f1", name: "ISO 27001" } as any);
    mockedMappedCount.mockResolvedValueOnce(0);
    mockedDelete.mockResolvedValueOnce({
      deleted: true,
      removedAttachmentKeys: [],
    });

    const response = await frameworkDeleteHandler(
      new Request("http://localhost/api/v1/frameworks/f1", {
        method: "DELETE",
      }),
      { params: Promise.resolve({ frameworkId: "f1" }) },
    );

    expect(response.status).toBe(204);
    expect(mockedDelete).toHaveBeenCalledWith("f1");
    expect(mockedLogApiAudit).toHaveBeenCalledWith(
      expect.anything(),
      AUDIT_ACTIONS.DELETE_FRAMEWORK,
      "Framework",
      "f1",
      undefined,
      "ISO 27001",
    );
  });

  it("deletes stale responsibility evidence after removing the framework", async () => {
    storageMocks.delete.mockReset();
    storageMocks.delete.mockResolvedValueOnce(undefined);
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.FRAMEWORKS_DELETE]));
    mockedGet.mockResolvedValueOnce({ id: "f1", name: "ISO 27001" } as any);
    mockedMappedCount.mockResolvedValueOnce(0);
    mockedDelete.mockResolvedValueOnce({
      deleted: true,
      removedAttachmentKeys: ["mitch-risk/stale.pdf"],
    });

    const response = await frameworkDeleteHandler(
      new Request("http://localhost/api/v1/frameworks/f1", {
        method: "DELETE",
      }),
      { params: Promise.resolve({ frameworkId: "f1" }) },
    );

    expect(response.status).toBe(204);
    expect(storageMocks.delete).toHaveBeenCalledWith("mitch-risk/stale.pdf");
  });

  it("still returns 204 when stale responsibility evidence deletion fails", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    storageMocks.delete.mockReset();
    storageMocks.delete.mockRejectedValueOnce(new Error("storage down"));
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.FRAMEWORKS_DELETE]));
    mockedGet.mockResolvedValueOnce({ id: "f1", name: "ISO 27001" } as any);
    mockedMappedCount.mockResolvedValueOnce(0);
    mockedDelete.mockResolvedValueOnce({
      deleted: true,
      removedAttachmentKeys: ["mitch-risk/stale.pdf"],
    });

    try {
      const response = await frameworkDeleteHandler(
        new Request("http://localhost/api/v1/frameworks/f1", {
          method: "DELETE",
        }),
        { params: Promise.resolve({ frameworkId: "f1" }) },
      );

      expect(response.status).toBe(204);
      expect(consoleError).toHaveBeenCalled();
    } finally {
      consoleError.mockRestore();
    }
  });
});

describe("GET /v1/dashboard", () => {
  it("returns 403 without vendors:view", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.ASSESSMENTS_VIEW]));
    const response = await dashboardHandler(
      new Request("http://localhost/api/v1/dashboard"),
    );
    expect(response.status).toBe(403);
  });

  it("returns dashboard data with responsibility summary", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.VENDORS_VIEW]));
    mockedDashboard.mockResolvedValueOnce({
      vendors: [],
      vendorCount: 0,
      averageScore: null,
      openFindings: 0,
      needsAttention: 0,
      scoreDistribution: { green: 0, amber: 0, red: 0, unscored: 0 },
      topDeficientControls: [],
      riskByTier: [],
      assessmentStatusCounts: {},
      vendorsByTier: {
        CRITICAL: 0,
        HIGH: 0,
        MEDIUM: 0,
        LOW: 0,
        Unspecified: 0,
      },
    } as any);
    const response = await dashboardHandler(
      new Request("http://localhost/api/v1/dashboard"),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    // The handler spreads the dashboard snapshot and appends only the
    // responsibility summary - assert the exact projected shape so silent
    // payload drift fails.
    expect(body).toEqual({
      vendors: [],
      vendorCount: 0,
      averageScore: null,
      openFindings: 0,
      needsAttention: 0,
      scoreDistribution: { green: 0, amber: 0, red: 0, unscored: 0 },
      topDeficientControls: [],
      riskByTier: [],
      assessmentStatusCounts: {},
      vendorsByTier: {
        CRITICAL: 0,
        HIGH: 0,
        MEDIUM: 0,
        LOW: 0,
        Unspecified: 0,
      },
      customerResponsibilitySummary: null,
    });
    expect(mockedDashboard).toHaveBeenLastCalledWith({
      includeFailedEmails: false,
      includeAssessmentAttentionLists: false,
      includeAssessmentData: false,
    });
  });

  it("includes assessment and finding metrics when the caller has assessments:view", async () => {
    mockedAuth.mockResolvedValueOnce(
      auth([PERMISSIONS.VENDORS_VIEW, PERMISSIONS.ASSESSMENTS_VIEW]),
    );
    mockedDashboard.mockResolvedValueOnce({
      vendors: [],
      vendorCount: 0,
      averageScore: null,
      openFindings: 2,
      needsAttention: 1,
      attentionBreakdown: {
        unreviewed: 1,
        overdueAssessments: 0,
        belowThreshold: 0,
        reassessments: 0,
        clarifications: 0,
        failedEmails: 0,
      },
      scoreDistribution: { green: 0, amber: 0, red: 0, unscored: 0 },
      topDeficientControls: [],
      riskByTier: [],
      assessmentStatusCounts: {},
      vendorsByTier: {
        CRITICAL: 0,
        HIGH: 0,
        MEDIUM: 0,
        LOW: 0,
        Unspecified: 0,
      },
    } as any);
    const response = await dashboardHandler(
      new Request("http://localhost/api/v1/dashboard"),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.openFindings).toBe(2);
    expect(mockedDashboard).toHaveBeenLastCalledWith({
      includeFailedEmails: false,
      includeAssessmentAttentionLists: true,
      includeAssessmentData: true,
    });
  });
});
