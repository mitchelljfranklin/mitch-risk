import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  permissions: ["vendors:view", "assessments:view"] as string[],
  listVendors: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  requirePermission: vi.fn(async () => ({
    id: "vendor-export-actor",
    roleId: "vendor-export-role",
    permissions: mocks.permissions,
  })),
  requireAnyPermission: vi.fn(),
  getCurrentUser: vi.fn(async () => null),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));
vi.mock("@/lib/db/vendors", () => ({
  createVendor: vi.fn(),
  createVendorAttachmentWithLock: vi.fn(),
  deleteVendor: vi.fn(),
  exportAllVendors: vi.fn(),
  findExistingVendorMatches: vi.fn(),
  getVendorAuditSnapshot: vi.fn(),
  getVendorName: vi.fn(),
  listVendors: mocks.listVendors,
  updateVendor: vi.fn(),
}));
vi.mock("@/lib/db/certifications", () => ({
  createCertificationWithAttachmentAndLock: vi.fn(),
  deleteAttachment: vi.fn(),
  getAttachment: vi.fn(),
}));
vi.mock("@/lib/db/assessments", () => ({
  getEvidenceWithAssessmentVendor: vi.fn(),
}));
vi.mock("@/lib/db/users", () => ({
  findAssignableUsersByEmails: vi.fn(),
  getAssignableUser: vi.fn(),
}));

import { exportVendorsPageCsvAction } from "@/lib/actions/vendors";

describe("vendor page CSV export sort gating", () => {
  beforeEach(() => {
    mocks.permissions = ["vendors:view", "assessments:view"];
    mocks.listVendors.mockReset();
    mocks.listVendors.mockResolvedValue({ vendors: [] });
  });

  it("forces name sorting for callers without assessments:view", async () => {
    mocks.permissions = ["vendors:view"];
    await exportVendorsPageCsvAction({ sort: "score-desc" });
    expect(mocks.listVendors).toHaveBeenCalledWith(
      expect.objectContaining({ sort: "name" }),
    );
  });

  it("allows assessment-derived sorting with assessments:view", async () => {
    await exportVendorsPageCsvAction({ sort: "score-desc" });
    expect(mocks.listVendors).toHaveBeenCalledWith(
      expect.objectContaining({ sort: "score-desc" }),
    );
  });
});
