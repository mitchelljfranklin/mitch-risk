import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  logAudit: vi.fn(),
  revalidatePath: vi.fn(),
  requirePermission: vi.fn(async () => ({ id: "user-1" })),
  updateControlSharedResponsibility: vi.fn(),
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
  deleteFrameworkIfUnmapped: vi.fn(),
  getFramework: vi.fn(),
  getMappedControlCountForFramework: vi.fn(),
  updateControlSharedResponsibility: mocks.updateControlSharedResponsibility,
}));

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
    mocks.updateControlSharedResponsibility.mockReset();
    mocks.updateControlSharedResponsibility.mockResolvedValue({
      id: "control-1",
      code: "AC-1",
      frameworkId: "framework-real",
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

    expect(mocks.updateControlSharedResponsibility).toHaveBeenCalledWith(
      "control-1",
      true,
    );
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
    expect(mocks.updateControlSharedResponsibility).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
