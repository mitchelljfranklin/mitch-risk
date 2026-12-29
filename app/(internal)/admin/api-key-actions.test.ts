import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  updateMany: vi.fn(),
  findUnique: vi.fn(),
  deleteMany: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));
vi.mock("@/lib/auth", () => ({
  requirePermission: vi.fn(async () => ({
    id: "admin-1",
    permissions: ["api:manage"],
  })),
  getCurrentUser: vi.fn(async () => ({ id: "admin-1" })),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    apiKey: {
      updateMany: mocks.updateMany,
      findUnique: mocks.findUnique,
      deleteMany: mocks.deleteMany,
    },
  },
}));
vi.mock("@/lib/db/audit", () => ({
  logAudit: mocks.logAudit,
  AUDIT_ACTIONS: {
    API_KEY_REVOKED: "API_KEY_REVOKED",
    API_KEY_ENABLED: "API_KEY_ENABLED",
    API_KEY_DELETED: "API_KEY_DELETED",
  },
  listAuditLogs: vi.fn(),
}));

import {
  createApiKeyAction,
  deleteApiKeyAction,
  toggleApiKeyAction,
} from "@/app/(internal)/admin/actions";

function keyForm(fields: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    formData.set(key, value);
  }
  return formData;
}

describe("API key management actions", () => {
  beforeEach(() => {
    mocks.updateMany.mockReset();
    mocks.findUnique.mockReset();
    mocks.deleteMany.mockReset();
    mocks.logAudit.mockReset();
    mocks.revalidatePath.mockReset();
  });

  it("ignores missing and unknown API key IDs instead of throwing", async () => {
    await toggleApiKeyAction(keyForm({}));
    await deleteApiKeyAction(keyForm({}));
    expect(mocks.updateMany).not.toHaveBeenCalled();

    mocks.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(
      toggleApiKeyAction(keyForm({ keyId: "missing", disabled: "true" })),
    ).resolves.toBeUndefined();
    mocks.findUnique.mockResolvedValueOnce(null);
    await expect(
      deleteApiKeyAction(keyForm({ keyId: "missing" })),
    ).resolves.toBeUndefined();
    expect(mocks.deleteMany).not.toHaveBeenCalled();
    expect(mocks.logAudit).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("rejects unsupported API key expiry values before creating a key", async () => {
    for (const expiresIn of ["", "-30", "999999999", "45", "abc"]) {
      await expect(
        createApiKeyAction(undefined, keyForm({ name: "CI Key", expiresIn })),
      ).resolves.toEqual({
        ok: false,
        message: "errors.invalidInput",
        field: "expiresIn",
      });
    }
  });

  it("updates and deletes existing API keys with audit", async () => {
    mocks.updateMany.mockResolvedValueOnce({ count: 1 });
    await toggleApiKeyAction(keyForm({ keyId: "key-1", disabled: "true" }));
    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: { id: "key-1" },
      data: { disabled: true },
    });
    expect(mocks.logAudit).toHaveBeenCalledWith(
      "admin-1",
      "API_KEY_REVOKED",
      "ApiKey",
      "key-1",
    );

    mocks.logAudit.mockClear();
    mocks.findUnique.mockResolvedValueOnce({ name: "CI Key" });
    mocks.deleteMany.mockResolvedValueOnce({ count: 1 });
    await deleteApiKeyAction(keyForm({ keyId: "key-1" }));
    expect(mocks.deleteMany).toHaveBeenCalledWith({ where: { id: "key-1" } });
    expect(mocks.logAudit).toHaveBeenCalledWith(
      "admin-1",
      "API_KEY_DELETED",
      "ApiKey",
      "key-1",
      undefined,
      "CI Key",
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/api");
  });
});
