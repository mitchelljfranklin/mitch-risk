import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  markUserActive: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: mocks.getCurrentUser,
  signOut: vi.fn(),
}));

vi.mock("@/lib/db/users", () => ({
  createPasswordResetToken: vi.fn(),
  consumeResetToken: vi.fn(),
  findUserByEmail: vi.fn(),
  hasLocalPassword: vi.fn(),
  markUserActive: mocks.markUserActive,
  resetUserPassword: vi.fn(),
}));

vi.mock("@/lib/db/audit", () => ({
  logAudit: vi.fn(),
  AUDIT_ACTIONS: { LOGIN: "LOGIN" },
}));

vi.mock("@/lib/settings", () => ({
  getAssessmentSettings: vi.fn(),
  getOrganizationSettings: vi.fn(),
}));

vi.mock("@/lib/email/mailer", () => ({
  sendEmail: vi.fn(),
}));

import { refreshSessionActivityAction } from "@/lib/actions/auth";

describe("refreshSessionActivityAction", () => {
  beforeEach(() => {
    mocks.getCurrentUser.mockReset();
    mocks.markUserActive.mockReset();
  });

  it("marks the authenticated user active", async () => {
    mocks.getCurrentUser.mockResolvedValueOnce({ id: "user-1" });
    await expect(refreshSessionActivityAction()).resolves.toBe(true);
    expect(mocks.markUserActive).toHaveBeenCalledWith("user-1");
  });

  it("returns false without writing when the session is gone", async () => {
    mocks.getCurrentUser.mockResolvedValueOnce(null);
    await expect(refreshSessionActivityAction()).resolves.toBe(false);
    expect(mocks.markUserActive).not.toHaveBeenCalled();
  });
});
