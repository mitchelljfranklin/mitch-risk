import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  updateMany: vi.fn(),
  findUnique: vi.fn(),
  deleteMany: vi.fn(),
  create: vi.fn(),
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
      create: mocks.create,
    },
  },
}));
vi.mock("@/lib/db/audit", () => ({
  logAudit: mocks.logAudit,
  AUDIT_ACTIONS: {
    API_KEY_CREATED: "API_KEY_CREATED",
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

const manageableKey = {
  name: "CI Key",
  permissions: ["api:manage"],
  creator: { role: { permissions: ["api:manage"] } },
};

describe("API key management actions", () => {
  beforeEach(() => {
    mocks.updateMany.mockReset();
    mocks.findUnique.mockReset();
    mocks.deleteMany.mockReset();
    mocks.create.mockReset();
    mocks.logAudit.mockReset();
    mocks.revalidatePath.mockReset();
  });

  it("ignores missing and unknown API key IDs instead of throwing", async () => {
    await toggleApiKeyAction(keyForm({}));
    await deleteApiKeyAction(keyForm({}));
    expect(mocks.updateMany).not.toHaveBeenCalled();

    mocks.findUnique.mockResolvedValueOnce(null);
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

  it("ignores non-string API key form values instead of querying Prisma", async () => {
    const formData = keyForm({});
    formData.set("keyId", new Blob(["not-a-string"]));
    await expect(toggleApiKeyAction(formData)).resolves.toBeUndefined();
    await expect(deleteApiKeyAction(formData)).resolves.toBeUndefined();
    expect(mocks.findUnique).not.toHaveBeenCalled();
    expect(mocks.updateMany).not.toHaveBeenCalled();
    expect(mocks.deleteMany).not.toHaveBeenCalled();
  });

  it("rejects API key names longer than 100 characters", async () => {
    await expect(
      createApiKeyAction(
        undefined,
        keyForm({ name: "x".repeat(101), expiresIn: "90" }),
      ),
    ).resolves.toEqual({
      ok: false,
      message: "errors.invalidInput",
      field: "name",
    });
  });

  it("enforces the PostgreSQL INT4 boundary on API key rate limits", async () => {
    await expect(
      createApiKeyAction(
        undefined,
        keyForm({
          name: "Boundary Key",
          expiresIn: "90",
          allowedIps: "",
          rateLimit: "2147483648",
          fullAccess: "on",
        }),
      ),
    ).resolves.toEqual({
      ok: false,
      message: "errors.invalidInput",
      field: "rateLimit",
    });
    expect(mocks.create).not.toHaveBeenCalled();

    mocks.create.mockResolvedValueOnce({ id: "key-max-rate" });
    const result = await createApiKeyAction(
      undefined,
      keyForm({
        name: "Boundary Key",
        expiresIn: "90",
        allowedIps: "",
        rateLimit: "2147483647",
        fullAccess: "on",
      }),
    );
    expect(result).toMatchObject({ ok: true });
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          rateLimitPerMin: 2_147_483_647,
        }),
      }),
    );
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

  it("denies toggling and deleting out-of-scope API keys", async () => {
    const adminKey = {
      name: "Admin Key",
      permissions: ["vendors:view"],
      creator: {
        role: { permissions: ["api:manage", "vendors:view"] },
      },
    };
    mocks.findUnique.mockResolvedValueOnce(adminKey);
    await expect(
      toggleApiKeyAction(keyForm({ keyId: "key-admin", disabled: "true" })),
    ).resolves.toBeUndefined();
    mocks.findUnique.mockResolvedValueOnce(adminKey);
    await expect(
      deleteApiKeyAction(keyForm({ keyId: "key-admin" })),
    ).resolves.toBeUndefined();

    expect(mocks.updateMany).not.toHaveBeenCalled();
    expect(mocks.deleteMany).not.toHaveBeenCalled();
    expect(mocks.logAudit).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("updates and deletes contained API keys with audit", async () => {
    mocks.findUnique.mockResolvedValueOnce(manageableKey);
    mocks.updateMany.mockResolvedValueOnce({ count: 1 });
    await toggleApiKeyAction(keyForm({ keyId: "key-1", disabled: "true" }));
    expect(mocks.findUnique).toHaveBeenCalledWith({
      where: { id: "key-1" },
      select: {
        permissions: true,
        creator: {
          select: {
            role: { select: { permissions: true } },
          },
        },
      },
    });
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
    mocks.findUnique.mockResolvedValueOnce(manageableKey);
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

  it("returns the one-time API key when post-commit audit logging fails", async () => {
    mocks.create.mockResolvedValueOnce({ id: "key-new" });
    mocks.logAudit.mockRejectedValueOnce(new Error("audit down"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const result = await createApiKeyAction(
        undefined,
        keyForm({
          name: "CI Key",
          expiresIn: "90",
          allowedIps: "",
          rateLimit: "",
          fullAccess: "on",
        }),
      );

      expect(result).toMatchObject({
        ok: true,
        key: expect.stringMatching(/^mrk_/),
      });
      expect(mocks.create).toHaveBeenCalledTimes(1);
      expect(mocks.logAudit).toHaveBeenCalledWith(
        "admin-1",
        "API_KEY_CREATED",
        "ApiKey",
        "key-new",
      );
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});
