import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ logAudit: vi.fn() }));

vi.mock("@/lib/db/audit", () => ({ logAudit: mocks.logAudit }));

import { logAuditBestEffort } from "@/lib/audit-best-effort";

describe("logAuditBestEffort", () => {
  beforeEach(() => {
    mocks.logAudit.mockReset();
  });

  it("forwards all audit arguments to logAudit", async () => {
    mocks.logAudit.mockResolvedValueOnce({ id: "audit-1" });

    await logAuditBestEffort(
      "user-1",
      "UPDATE_VENDOR",
      "Vendor",
      "vendor-1",
      { changes: ["name"] },
      "Acme",
    );

    expect(mocks.logAudit).toHaveBeenCalledWith(
      "user-1",
      "UPDATE_VENDOR",
      "Vendor",
      "vendor-1",
      { changes: ["name"] },
      "Acme",
    );
  });

  it("logs audit write failures without rejecting the caller", async () => {
    mocks.logAudit.mockRejectedValueOnce(new Error("audit down"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      await expect(
        logAuditBestEffort("user-1", "UPDATE_VENDOR", "Vendor", "vendor-1"),
      ).resolves.toBeUndefined();
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});
