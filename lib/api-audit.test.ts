import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ logAudit: vi.fn() }));

vi.mock("@/lib/db/audit", () => ({ logAudit: mocks.logAudit }));

import { logApiAudit } from "@/lib/api-audit";

const auth = {
  userId: "user-1",
  roleId: "role-1",
  permissions: ["vendors:edit"],
  method: "apikey" as const,
  apiKeyId: "key-1",
};

describe("logApiAudit", () => {
  beforeEach(() => {
    mocks.logAudit.mockReset();
  });

  it("records API attribution", async () => {
    mocks.logAudit.mockResolvedValueOnce({ id: "audit-1" });
    await logApiAudit(auth, "UPDATE_VENDOR", "Vendor", "vendor-1", {
      change: "name",
    });
    expect(mocks.logAudit).toHaveBeenCalledWith(
      "user-1",
      "UPDATE_VENDOR",
      "Vendor",
      "vendor-1",
      { via: "api", apiKeyId: "key-1", change: "name" },
      undefined,
    );
  });

  it("does not fail a completed mutation when audit writing fails", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.logAudit.mockRejectedValueOnce(new Error("audit db down"));
    try {
      await expect(
        logApiAudit(auth, "UPDATE_VENDOR", "Vendor", "vendor-1"),
      ).resolves.toBeUndefined();
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});
