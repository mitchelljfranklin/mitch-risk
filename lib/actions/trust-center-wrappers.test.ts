import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  getCurrentUser: vi.fn(),
  revalidatePath: vi.fn(),
  logAudit: vi.fn(),
  getTrustCenterSettings: vi.fn(),
  updateTrustCenterSettings: vi.fn(),
  getTrustDocument: vi.fn(),
  deleteTrustDocument: vi.fn(),
  moveTrustDocument: vi.fn(),
  getTrustSubprocessor: vi.fn(),
  deleteTrustSubprocessor: vi.fn(),
  moveTrustSubprocessor: vi.fn(),
  createTrustBadge: vi.fn(),
  createTrustDocumentWithFile: vi.fn(),
  createTrustSection: vi.fn(),
  createTrustSubprocessor: vi.fn(),
  deleteTrustBadge: vi.fn(),
  deleteTrustSection: vi.fn(),
  getTrustBadge: vi.fn(),
  getTrustSection: vi.fn(),
  moveTrustBadge: vi.fn(),
  moveTrustSection: vi.fn(),
  updateTrustBadge: vi.fn(),
  updateTrustDocument: vi.fn(),
  updateTrustDocumentWithFile: vi.fn(),
  updateTrustSection: vi.fn(),
  updateTrustSubprocessor: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));
vi.mock("@/lib/auth", () => ({
  requirePermission: mocks.requirePermission,
  getCurrentUser: mocks.getCurrentUser,
}));
vi.mock("@/lib/db/audit", () => ({
  logAudit: mocks.logAudit,
  AUDIT_ACTIONS: {
    UPDATE_TRUST_CENTER: "UPDATE_TRUST_CENTER",
    DELETE_TRUST_CENTER: "DELETE_TRUST_CENTER",
    MOVE_TRUST_CENTER: "MOVE_TRUST_CENTER",
    UPDATE_SETTINGS: "UPDATE_SETTINGS",
  },
}));
vi.mock("@/lib/settings", () => ({
  getTrustCenterSettings: mocks.getTrustCenterSettings,
  updateTrustCenterSettings: mocks.updateTrustCenterSettings,
}));
vi.mock("@/lib/db/trust-center", () => ({
  createTrustBadge: mocks.createTrustBadge,
  createTrustDocumentWithFile: mocks.createTrustDocumentWithFile,
  createTrustSection: mocks.createTrustSection,
  createTrustSubprocessor: mocks.createTrustSubprocessor,
  deleteTrustBadge: mocks.deleteTrustBadge,
  deleteTrustDocument: mocks.deleteTrustDocument,
  deleteTrustSection: mocks.deleteTrustSection,
  deleteTrustSubprocessor: mocks.deleteTrustSubprocessor,
  getTrustBadge: mocks.getTrustBadge,
  getTrustDocument: mocks.getTrustDocument,
  getTrustSection: mocks.getTrustSection,
  getTrustSubprocessor: mocks.getTrustSubprocessor,
  moveTrustBadge: mocks.moveTrustBadge,
  moveTrustDocument: mocks.moveTrustDocument,
  moveTrustSection: mocks.moveTrustSection,
  moveTrustSubprocessor: mocks.moveTrustSubprocessor,
  updateTrustBadge: mocks.updateTrustBadge,
  updateTrustDocument: mocks.updateTrustDocument,
  updateTrustDocumentWithFile: mocks.updateTrustDocumentWithFile,
  updateTrustSection: mocks.updateTrustSection,
  updateTrustSubprocessor: mocks.updateTrustSubprocessor,
}));
vi.mock("@/lib/storage", () => ({
  storage: { delete: vi.fn(), save: vi.fn() },
}));
vi.mock("@/lib/public-fetch", () => ({
  fetchPinnedHttps: vi.fn(),
  resolvePublicHttpsTarget: vi.fn(),
}));

import { Prisma } from "../../prisma/generated/prisma/client";
import {
  deleteTrustDocumentAction,
  deleteTrustSubprocessorAction,
  moveTrustDocumentAction,
  moveTrustSubprocessorAction,
  saveTrustCenterSettings,
} from "@/lib/actions/trust-center";
import { PERMISSIONS } from "@/lib/permissions";

function formDataWith(fields: Record<string, string | boolean>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (typeof value === "boolean") {
      if (value) formData.set(key, "on");
    } else {
      formData.set(key, value);
    }
  }
  return formData;
}

function notFoundError() {
  return new Prisma.PrismaClientKnownRequestError("Record not found", {
    code: "P2025",
    clientVersion: "test",
  });
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) {
    mock.mockReset();
  }
  mocks.requirePermission.mockResolvedValue({ id: "user-1" });
  mocks.getCurrentUser.mockResolvedValue({ id: "user-1" });
  mocks.logAudit.mockResolvedValue(undefined);
  mocks.getTrustCenterSettings.mockResolvedValue({
    enabled: false,
    intro: "Old intro",
    contactEmail: "",
    includeInInvites: false,
    pageLoadsPerMin: 30,
    downloadsPerMin: 30,
  });
  mocks.updateTrustCenterSettings.mockResolvedValue(undefined);
});

describe("saveTrustCenterSettings", () => {
  it("requires trust center manage permission", async () => {
    mocks.requirePermission.mockRejectedValueOnce(new Error("forbidden"));

    await expect(
      saveTrustCenterSettings(undefined, formDataWith({ intro: "Hi" })),
    ).rejects.toThrow("forbidden");
    expect(mocks.requirePermission).toHaveBeenCalledWith(
      PERMISSIONS.TRUSTCENTER_MANAGE,
    );
    expect(mocks.updateTrustCenterSettings).not.toHaveBeenCalled();
  });

  it("returns field-level validation errors without saving", async () => {
    await expect(
      saveTrustCenterSettings(
        undefined,
        formDataWith({
          contactEmail: "not-an-email",
          pageLoadsPerMin: "30",
          downloadsPerMin: "30",
        }),
      ),
    ).resolves.toEqual({
      ok: false,
      message: "errors.invalidEmail",
      field: "contactEmail",
    });

    await expect(
      saveTrustCenterSettings(
        undefined,
        formDataWith({
          intro: "Hi",
          pageLoadsPerMin: "0",
          downloadsPerMin: "30",
        }),
      ),
    ).resolves.toEqual({
      ok: false,
      message: "errors.invalidInput",
      field: "pageLoadsPerMin",
    });
    expect(mocks.updateTrustCenterSettings).not.toHaveBeenCalled();
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it("saves parsed settings and audits only changed fields", async () => {
    const result = await saveTrustCenterSettings(
      undefined,
      formDataWith({
        enabled: true,
        intro: "New intro",
        contactEmail: "security@example.test",
        includeInInvites: false,
        pageLoadsPerMin: "40",
        downloadsPerMin: "20",
      }),
    );

    expect(result).toEqual({
      ok: true,
      message: "success",
      savedTrustCenterSettings: {
        enabled: true,
        intro: "New intro",
        contactEmail: "security@example.test",
        includeInInvites: false,
        pageLoadsPerMin: 40,
        downloadsPerMin: 20,
      },
    });
    expect(mocks.updateTrustCenterSettings).toHaveBeenCalledWith({
      enabled: true,
      intro: "New intro",
      contactEmail: "security@example.test",
      includeInInvites: false,
      pageLoadsPerMin: 40,
      downloadsPerMin: 20,
    });
    expect(mocks.logAudit).toHaveBeenCalledTimes(1);
    expect(mocks.logAudit).toHaveBeenCalledWith(
      "user-1",
      "UPDATE_SETTINGS",
      "Setting",
      "trustcenter",
      expect.objectContaining({
        changes: [
          "enabled",
          "intro",
          "contactEmail",
          "pageLoadsPerMin",
          "downloadsPerMin",
        ],
      }),
    );
  });

  it("skips the audit entry when parsed settings are unchanged", async () => {
    mocks.getTrustCenterSettings.mockResolvedValueOnce({
      enabled: true,
      intro: "Same",
      contactEmail: "security@example.test",
      includeInInvites: false,
      pageLoadsPerMin: 30,
      downloadsPerMin: 30,
    });

    await expect(
      saveTrustCenterSettings(
        undefined,
        formDataWith({
          enabled: true,
          intro: "Same",
          contactEmail: "security@example.test",
          pageLoadsPerMin: "30",
          downloadsPerMin: "30",
        }),
      ),
    ).resolves.toEqual({
      ok: true,
      message: "success",
      savedTrustCenterSettings: {
        enabled: true,
        intro: "Same",
        contactEmail: "security@example.test",
        includeInInvites: false,
        pageLoadsPerMin: 30,
        downloadsPerMin: 30,
      },
    });
    expect(mocks.updateTrustCenterSettings).toHaveBeenCalledTimes(1);
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });
});

describe("trust document move/delete wrappers", () => {
  it("treats missing documents, invalid directions, and races as no-ops", async () => {
    await expect(
      deleteTrustDocumentAction(formDataWith({ id: "" })),
    ).resolves.toBeUndefined();
    expect(mocks.getTrustDocument).not.toHaveBeenCalled();

    mocks.getTrustDocument.mockResolvedValueOnce(null);
    await expect(
      deleteTrustDocumentAction(formDataWith({ id: "missing" })),
    ).resolves.toBeUndefined();

    await expect(
      moveTrustDocumentAction(formDataWith({ id: "doc-1", direction: "left" })),
    ).resolves.toBeUndefined();
    expect(mocks.moveTrustDocument).not.toHaveBeenCalled();

    mocks.moveTrustDocument.mockResolvedValueOnce(false);
    await expect(
      moveTrustDocumentAction(formDataWith({ id: "doc-1", direction: "up" })),
    ).resolves.toBeUndefined();

    mocks.getTrustDocument.mockResolvedValueOnce({ title: "Race doc" });
    mocks.deleteTrustDocument.mockRejectedValueOnce(notFoundError());
    await expect(
      deleteTrustDocumentAction(formDataWith({ id: "doc-race" })),
    ).resolves.toBeUndefined();
    expect(mocks.logAudit).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("deletes and moves documents with audit and trust path revalidation", async () => {
    mocks.getTrustDocument.mockResolvedValueOnce({ title: "Policy PDF" });
    mocks.deleteTrustDocument.mockResolvedValueOnce(undefined);
    await deleteTrustDocumentAction(formDataWith({ id: "doc-1" }));
    expect(mocks.deleteTrustDocument).toHaveBeenCalledWith("doc-1");
    expect(mocks.logAudit).toHaveBeenCalledWith(
      "user-1",
      "DELETE_TRUST_CENTER",
      "TrustCenter",
      "doc-1",
      undefined,
      "Policy PDF",
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/trust-center");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/trust");

    mocks.logAudit.mockClear();
    mocks.revalidatePath.mockClear();
    mocks.moveTrustDocument.mockResolvedValueOnce(true);
    await moveTrustDocumentAction(
      formDataWith({ id: "doc-1", direction: "down" }),
    );
    expect(mocks.moveTrustDocument).toHaveBeenCalledWith("doc-1", "down");
    expect(mocks.logAudit).toHaveBeenCalledWith(
      "user-1",
      "MOVE_TRUST_CENTER",
      "TrustCenter",
      "doc-1",
      undefined,
      undefined,
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/trust-center");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/trust");
  });
});

describe("trust subprocessor move/delete wrappers", () => {
  it("treats missing subprocessors, invalid directions, and races as no-ops", async () => {
    await expect(
      deleteTrustSubprocessorAction(formDataWith({ id: "" })),
    ).resolves.toBeUndefined();
    expect(mocks.getTrustSubprocessor).not.toHaveBeenCalled();

    mocks.getTrustSubprocessor.mockResolvedValueOnce(null);
    await expect(
      deleteTrustSubprocessorAction(formDataWith({ id: "missing" })),
    ).resolves.toBeUndefined();

    await expect(
      moveTrustSubprocessorAction(
        formDataWith({ id: "sub-1", direction: "next" }),
      ),
    ).resolves.toBeUndefined();
    expect(mocks.moveTrustSubprocessor).not.toHaveBeenCalled();

    mocks.moveTrustSubprocessor.mockResolvedValueOnce(false);
    await expect(
      moveTrustSubprocessorAction(
        formDataWith({ id: "sub-1", direction: "up" }),
      ),
    ).resolves.toBeUndefined();

    mocks.getTrustSubprocessor.mockResolvedValueOnce({ name: "Race sub" });
    mocks.deleteTrustSubprocessor.mockRejectedValueOnce(notFoundError());
    await expect(
      deleteTrustSubprocessorAction(formDataWith({ id: "sub-race" })),
    ).resolves.toBeUndefined();
    expect(mocks.logAudit).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("deletes and moves subprocessors with audit and trust path revalidation", async () => {
    mocks.getTrustSubprocessor.mockResolvedValueOnce({ name: "Cloud Host" });
    mocks.deleteTrustSubprocessor.mockResolvedValueOnce(undefined);
    await deleteTrustSubprocessorAction(formDataWith({ id: "sub-1" }));
    expect(mocks.deleteTrustSubprocessor).toHaveBeenCalledWith("sub-1");
    expect(mocks.logAudit).toHaveBeenCalledWith(
      "user-1",
      "DELETE_TRUST_CENTER",
      "TrustCenter",
      "sub-1",
      undefined,
      "Cloud Host",
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/trust-center");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/trust");

    mocks.logAudit.mockClear();
    mocks.revalidatePath.mockClear();
    mocks.moveTrustSubprocessor.mockResolvedValueOnce(true);
    await moveTrustSubprocessorAction(
      formDataWith({ id: "sub-1", direction: "up" }),
    );
    expect(mocks.moveTrustSubprocessor).toHaveBeenCalledWith("sub-1", "up");
    expect(mocks.logAudit).toHaveBeenCalledWith(
      "user-1",
      "MOVE_TRUST_CENTER",
      "TrustCenter",
      "sub-1",
      undefined,
      undefined,
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/trust-center");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/trust");
  });
});
