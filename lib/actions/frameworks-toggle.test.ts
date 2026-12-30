import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  logAudit: vi.fn(),
  revalidatePath: vi.fn(),
  requirePermission: vi.fn(async () => ({ id: "user-1" })),
  setControlSharedResponsibilityAndReconcile: vi.fn(),
  storageDelete: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));
vi.mock("@/lib/auth", () => ({
  requirePermission: mocks.requirePermission,
}));
vi.mock("@/lib/db/audit", () => ({
  logAudit: mocks.logAudit,
  AUDIT_ACTIONS: {
    MARK_CONTROL_SHARED: "MARK_CONTROL_SHARED",
    UNMARK_CONTROL_SHARED: "UNMARK_CONTROL_SHARED",
  },
}));
vi.mock("@/lib/db/frameworks", () => ({
  createFrameworkWithControls: vi.fn(),
  deleteFrameworkWithResponsibilityCleanup: vi.fn(),
  getFramework: vi.fn(),
  getMappedControlCountForFramework: vi.fn(),
}));
vi.mock("@/lib/db/customer-responsibility", () => ({
  setControlSharedResponsibilityAndReconcile:
    mocks.setControlSharedResponsibilityAndReconcile,
}));
vi.mock("@/lib/storage", () => ({
  storage: { delete: mocks.storageDelete },
}));

import { Prisma } from "../../prisma/generated/prisma/client";
import { toggleSharedResponsibilityAction } from "@/lib/actions/frameworks";

function toggleForm(fields: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    formData.set(key, value);
  }
  return formData;
}

describe("toggleSharedResponsibilityAction", () => {
  beforeEach(() => {
    mocks.logAudit.mockReset();
    mocks.revalidatePath.mockReset();
    mocks.storageDelete.mockReset();
    mocks.setControlSharedResponsibilityAndReconcile.mockReset();
    mocks.setControlSharedResponsibilityAndReconcile.mockResolvedValue({
      control: {
        id: "control-1",
        code: "AC-1",
        frameworkId: "framework-real",
      },
      removedAttachmentKeys: [],
      affectedVendorIds: [],
    });
  });

  it("revalidates the control's framework and control route, not a posted framework ID", async () => {
    await toggleSharedResponsibilityAction(
      toggleForm({
        controlId: "control-1",
        isShared: "true",
        frameworkId: "framework-spoofed",
      }),
    );

    expect(
      mocks.setControlSharedResponsibilityAndReconcile,
    ).toHaveBeenCalledWith("control-1", true);
    expect(mocks.logAudit).toHaveBeenCalledWith(
      "user-1",
      "MARK_CONTROL_SHARED",
      "Control",
      "control-1",
      { code: "AC-1", framework: "framework-real" },
    );
    expect(mocks.revalidatePath).toHaveBeenCalledTimes(2);
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      "/frameworks/framework-real",
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      "/frameworks/framework-real/controls/control-1",
    );
    expect(mocks.revalidatePath).not.toHaveBeenCalledWith(
      "/frameworks/framework-spoofed",
    );
  });

  it("does nothing when controlId is missing", async () => {
    await toggleSharedResponsibilityAction(toggleForm({ isShared: "true" }));
    expect(
      mocks.setControlSharedResponsibilityAndReconcile,
    ).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("treats a missing control update as a no-op without audit or revalidation", async () => {
    mocks.setControlSharedResponsibilityAndReconcile.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("Record not found", {
        code: "P2025",
        clientVersion: "test",
      }),
    );

    await expect(
      toggleSharedResponsibilityAction(
        toggleForm({ controlId: "missing-control", isShared: "true" }),
      ),
    ).resolves.toBeUndefined();

    expect(mocks.logAudit).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("deletes stale responsibility evidence and revalidates affected vendors", async () => {
    mocks.setControlSharedResponsibilityAndReconcile.mockResolvedValueOnce({
      control: {
        id: "control-1",
        code: "AC-1",
        frameworkId: "framework-real",
      },
      removedAttachmentKeys: ["mitch-risk/stale.pdf"],
      affectedVendorIds: ["vendor-1"],
    });
    mocks.storageDelete.mockResolvedValueOnce(undefined);

    await toggleSharedResponsibilityAction(
      toggleForm({ controlId: "control-1", isShared: "false" }),
    );

    expect(mocks.storageDelete).toHaveBeenCalledWith("mitch-risk/stale.pdf");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/vendors/vendor-1");
  });

  it("keeps shared-responsibility toggles successful when audit logging fails", async () => {
    mocks.logAudit.mockRejectedValueOnce(new Error("audit down"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      await toggleSharedResponsibilityAction(
        toggleForm({ controlId: "control-1", isShared: "true" }),
      );

      expect(
        mocks.setControlSharedResponsibilityAndReconcile,
      ).toHaveBeenCalledWith("control-1", true);
      expect(mocks.revalidatePath).toHaveBeenCalledTimes(2);
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});
