import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  redirect: vi.fn(),
  requirePermission: vi.fn(),
  getFramework: vi.fn(),
  getMappedControlCountForFramework: vi.fn(),
  deleteFrameworkWithResponsibilityCleanup: vi.fn(),
  logAudit: vi.fn(),
  storageDelete: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));
vi.mock("@/lib/auth", () => ({
  requirePermission: mocks.requirePermission,
}));
vi.mock("@/lib/db/audit", () => ({
  logAudit: mocks.logAudit,
  AUDIT_ACTIONS: {
    DELETE_FRAMEWORK: "DELETE_FRAMEWORK",
    CREATE_FRAMEWORK: "CREATE_FRAMEWORK",
  },
}));
vi.mock("@/lib/db/frameworks", () => ({
  createFrameworkWithControls: vi.fn(),
  deleteFrameworkWithResponsibilityCleanup:
    mocks.deleteFrameworkWithResponsibilityCleanup,
  getFramework: mocks.getFramework,
  getMappedControlCountForFramework: mocks.getMappedControlCountForFramework,
}));
vi.mock("@/lib/db/customer-responsibility", () => ({
  setControlSharedResponsibilityAndReconcile: vi.fn(),
}));
vi.mock("@/lib/storage", () => ({
  storage: { delete: mocks.storageDelete },
}));

import { deleteFrameworkAction } from "@/lib/actions/frameworks";
import { PERMISSIONS } from "@/lib/permissions";

function frameworkForm(frameworkId: string): FormData {
  const formData = new FormData();
  formData.set("frameworkId", frameworkId);
  return formData;
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) {
    mock.mockReset();
  }
  mocks.requirePermission.mockResolvedValue({ id: "user-1" });
  mocks.getFramework.mockResolvedValue({
    id: "framework-1",
    name: "Test Framework",
    version: "1.0",
  });
  mocks.getMappedControlCountForFramework.mockResolvedValue(0);
  mocks.deleteFrameworkWithResponsibilityCleanup.mockResolvedValue({
    deleted: true,
    removedAttachmentKeys: [],
  });
  mocks.logAudit.mockResolvedValue(undefined);
  mocks.storageDelete.mockResolvedValue(undefined);
  mocks.redirect.mockImplementation((url: string): never => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  });
});

describe("deleteFrameworkAction", () => {
  it("requires frameworks:delete before touching framework data", async () => {
    mocks.requirePermission.mockRejectedValueOnce(new Error("forbidden"));

    await expect(
      deleteFrameworkAction(frameworkForm("framework-1")),
    ).rejects.toThrow("forbidden");
    expect(mocks.requirePermission).toHaveBeenCalledWith(
      PERMISSIONS.FRAMEWORKS_DELETE,
    );
    expect(mocks.getFramework).not.toHaveBeenCalled();
  });

  it("redirects with the mapped count instead of deleting mapped frameworks", async () => {
    mocks.getMappedControlCountForFramework.mockResolvedValueOnce(3);

    await expect(
      deleteFrameworkAction(frameworkForm("framework-1")),
    ).rejects.toThrow("NEXT_REDIRECT:/frameworks?deleteBlocked=3");
    expect(
      mocks.deleteFrameworkWithResponsibilityCleanup,
    ).not.toHaveBeenCalled();
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it("re-checks mappings when a control is mapped during deletion", async () => {
    mocks.getMappedControlCountForFramework
      .mockResolvedValueOnce(0)
      .mockResolvedValueOnce(2);
    mocks.deleteFrameworkWithResponsibilityCleanup.mockResolvedValueOnce({
      deleted: false,
      removedAttachmentKeys: [],
    });

    await expect(
      deleteFrameworkAction(frameworkForm("framework-1")),
    ).rejects.toThrow("NEXT_REDIRECT:/frameworks?deleteBlocked=2");
    expect(mocks.deleteFrameworkWithResponsibilityCleanup).toHaveBeenCalledWith(
      "framework-1",
    );
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it("redirects without auditing when the framework disappears concurrently", async () => {
    mocks.getMappedControlCountForFramework
      .mockResolvedValueOnce(0)
      .mockResolvedValueOnce(0);
    mocks.deleteFrameworkWithResponsibilityCleanup.mockResolvedValueOnce({
      deleted: false,
      removedAttachmentKeys: [],
    });

    await expect(
      deleteFrameworkAction(frameworkForm("framework-1")),
    ).rejects.toThrow("NEXT_REDIRECT:/frameworks");
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it("deletes, audits the framework name/version, and redirects to the list", async () => {
    await expect(
      deleteFrameworkAction(frameworkForm("framework-1")),
    ).rejects.toThrow("NEXT_REDIRECT:/frameworks");

    expect(mocks.deleteFrameworkWithResponsibilityCleanup).toHaveBeenCalledWith(
      "framework-1",
    );
    const auditCall = mocks.logAudit.mock.calls[0]!;
    expect(auditCall.slice(0, 4)).toEqual([
      "user-1",
      "DELETE_FRAMEWORK",
      "Framework",
      "framework-1",
    ]);
    expect(auditCall[4]).toEqual({ version: "1.0" });
    expect(auditCall[5]).toBe("Test Framework");
    expect(mocks.redirect).toHaveBeenLastCalledWith("/frameworks");
  });

  it("deletes stale responsibility evidence returned by framework cleanup", async () => {
    mocks.deleteFrameworkWithResponsibilityCleanup.mockResolvedValueOnce({
      deleted: true,
      removedAttachmentKeys: [
        "mitch-risk/stale-1.pdf",
        "mitch-risk/stale-2.pdf",
      ],
    });

    await expect(
      deleteFrameworkAction(frameworkForm("framework-1")),
    ).rejects.toThrow("NEXT_REDIRECT:/frameworks");

    expect(mocks.storageDelete).toHaveBeenCalledWith("mitch-risk/stale-1.pdf");
    expect(mocks.storageDelete).toHaveBeenCalledWith("mitch-risk/stale-2.pdf");
  });

  it("still deletes and redirects when stale responsibility storage deletion fails", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    mocks.deleteFrameworkWithResponsibilityCleanup.mockResolvedValueOnce({
      deleted: true,
      removedAttachmentKeys: ["mitch-risk/stale.pdf"],
    });
    mocks.storageDelete.mockRejectedValueOnce(new Error("storage down"));

    try {
      await expect(
        deleteFrameworkAction(frameworkForm("framework-1")),
      ).rejects.toThrow("NEXT_REDIRECT:/frameworks");
      expect(mocks.logAudit).toHaveBeenCalled();
      expect(consoleError).toHaveBeenCalled();
    } finally {
      consoleError.mockRestore();
    }
  });

  it("still redirects when audit logging fails after deletion", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    mocks.logAudit.mockRejectedValueOnce(new Error("audit down"));

    try {
      await expect(
        deleteFrameworkAction(frameworkForm("framework-1")),
      ).rejects.toThrow("NEXT_REDIRECT:/frameworks");
      expect(
        mocks.deleteFrameworkWithResponsibilityCleanup,
      ).toHaveBeenCalledOnce();
      expect(consoleError).toHaveBeenCalled();
    } finally {
      consoleError.mockRestore();
    }
  });
});
