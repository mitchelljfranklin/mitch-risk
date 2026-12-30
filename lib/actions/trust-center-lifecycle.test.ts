import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getTrustBadge: vi.fn(),
  createTrustBadge: vi.fn(),
  updateTrustBadge: vi.fn(),
  getTrustDocument: vi.fn(),
  createTrustDocumentWithFile: vi.fn(),
  updateTrustDocument: vi.fn(),
  updateTrustDocumentWithFile: vi.fn(),
  getTrustSubprocessor: vi.fn(),
  createTrustSubprocessor: vi.fn(),
  updateTrustSubprocessor: vi.fn(),
  getTrustSection: vi.fn(),
  createTrustSection: vi.fn(),
  updateTrustSection: vi.fn(),
  deleteTrustSection: vi.fn(),
  moveTrustSection: vi.fn(),
  deleteTrustBadge: vi.fn(),
  moveTrustBadge: vi.fn(),
  storageSave: vi.fn(),
  storageDelete: vi.fn(),
  getCurrentUser: vi.fn(),
  logAudit: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  requirePermission: vi.fn().mockResolvedValue(undefined),
  getCurrentUser: mocks.getCurrentUser,
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

vi.mock("@/lib/db/audit", () => ({
  logAudit: mocks.logAudit,
  AUDIT_ACTIONS: {
    UPDATE_TRUST_CENTER: "UPDATE_TRUST_CENTER",
    DELETE_TRUST_CENTER: "DELETE_TRUST_CENTER",
    MOVE_TRUST_CENTER: "MOVE_TRUST_CENTER",
  },
}));

vi.mock("@/lib/db/trust-center", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/trust-center")>();
  return {
    ...actual,
    getTrustBadge: mocks.getTrustBadge,
    createTrustBadge: mocks.createTrustBadge,
    updateTrustBadge: mocks.updateTrustBadge,
    getTrustDocument: mocks.getTrustDocument,
    createTrustDocumentWithFile: mocks.createTrustDocumentWithFile,
    updateTrustDocument: mocks.updateTrustDocument,
    updateTrustDocumentWithFile: mocks.updateTrustDocumentWithFile,
    getTrustSubprocessor: mocks.getTrustSubprocessor,
    createTrustSubprocessor: mocks.createTrustSubprocessor,
    updateTrustSubprocessor: mocks.updateTrustSubprocessor,
    getTrustSection: mocks.getTrustSection,
    createTrustSection: mocks.createTrustSection,
    updateTrustSection: mocks.updateTrustSection,
    deleteTrustSection: mocks.deleteTrustSection,
    moveTrustSection: mocks.moveTrustSection,
    deleteTrustBadge: mocks.deleteTrustBadge,
    moveTrustBadge: mocks.moveTrustBadge,
  };
});

vi.mock("@/lib/storage", () => ({
  storage: {
    save: mocks.storageSave,
    delete: mocks.storageDelete,
    read: vi.fn(),
    list: vi.fn(),
  },
}));

import {
  deleteTrustBadgeAction,
  deleteTrustSectionAction,
  moveTrustBadgeAction,
  moveTrustSectionAction,
  saveTrustBadgeAction,
  saveTrustDocumentAction,
  saveTrustSectionAction,
  saveTrustSubprocessorAction,
} from "@/lib/actions/trust-center";

const minimalPng = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

const minimalPdf = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF",
  "utf8",
);

function formDataWith(
  fields: Record<string, string | boolean | File>,
): FormData {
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

function testFile(name: string, buffer: Buffer, type: string): File {
  return new File([new Uint8Array(buffer)], name, { type });
}

function lastSavedKey(): string {
  const calls = mocks.storageSave.mock.calls;
  const savedKey = calls[calls.length - 1]?.[0];
  expect(typeof savedKey).toBe("string");
  return savedKey as string;
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) {
    mock.mockReset();
  }
  mocks.getCurrentUser.mockResolvedValue(null);
  mocks.storageSave.mockResolvedValue(undefined);
  mocks.storageDelete.mockResolvedValue(undefined);
});

describe("trust center save lifecycle", () => {
  it("keeps the old badge file and removes the new file when the DB update fails", async () => {
    mocks.getTrustBadge.mockResolvedValue({
      id: "badge-1",
      imageKey: "mitch-risk/trust-badge-old.png",
      issuedDate: null,
      expiresDate: null,
    });
    mocks.updateTrustBadge.mockRejectedValue(new Error("db write failed"));

    const result = await saveTrustBadgeAction(
      undefined,
      formDataWith({
        id: "badge-1",
        title: "Badge",
        imageFile: testFile("badge.png", minimalPng, "image/png"),
      }),
    );

    expect(result).toMatchObject({ ok: false, message: "errors.saveFailed" });
    const newKey = lastSavedKey();
    expect(mocks.storageDelete).toHaveBeenCalledTimes(1);
    expect(mocks.storageDelete).toHaveBeenCalledWith(newKey);
    expect(mocks.storageDelete).not.toHaveBeenCalledWith(
      "mitch-risk/trust-badge-old.png",
    );
  });

  it("returns a save error without persisting when storing badge or logo images fails", async () => {
    mocks.storageSave.mockRejectedValue(new Error("disk full"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const badgeResult = await saveTrustBadgeAction(
        undefined,
        formDataWith({
          title: "Badge",
          imageFile: testFile("badge.png", minimalPng, "image/png"),
        }),
      );
      expect(badgeResult).toMatchObject({
        ok: false,
        message: "errors.saveFailed",
        field: "imageFile",
      });
      expect(mocks.createTrustBadge).not.toHaveBeenCalled();
      expect(mocks.updateTrustBadge).not.toHaveBeenCalled();

      const subprocessorResult = await saveTrustSubprocessorAction(
        undefined,
        formDataWith({
          name: "Subprocessor",
          logoFile: testFile("logo.png", minimalPng, "image/png"),
        }),
      );
      expect(subprocessorResult).toMatchObject({
        ok: false,
        message: "errors.saveFailed",
        field: "logoFile",
      });
      expect(mocks.createTrustSubprocessor).not.toHaveBeenCalled();
      expect(mocks.updateTrustSubprocessor).not.toHaveBeenCalled();
      expect(mocks.storageDelete).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("does not delete the committed badge image when audit logging fails", async () => {
    mocks.getTrustBadge.mockResolvedValue({
      id: "badge-1",
      imageKey: "mitch-risk/trust-badge-old.png",
      issuedDate: null,
      expiresDate: null,
    });
    mocks.updateTrustBadge.mockResolvedValue({ id: "badge-1" });
    mocks.getCurrentUser.mockResolvedValue({ id: "user-1" });
    mocks.logAudit.mockRejectedValue(new Error("audit failed"));

    const result = await saveTrustBadgeAction(
      undefined,
      formDataWith({
        id: "badge-1",
        title: "Badge",
        imageFile: testFile("badge.png", minimalPng, "image/png"),
      }),
    );

    expect(result).toMatchObject({ ok: true, message: "errors.badgeSaved" });
    const newKey = lastSavedKey();
    expect(mocks.storageDelete).toHaveBeenCalledTimes(1);
    expect(mocks.storageDelete).toHaveBeenCalledWith(
      "mitch-risk/trust-badge-old.png",
    );
    expect(mocks.storageDelete).not.toHaveBeenCalledWith(newKey);
  });

  it("keeps the old subprocessor logo and removes the new file when the DB update fails", async () => {
    mocks.getTrustSubprocessor.mockResolvedValue({
      id: "sub-1",
      logoKey: "mitch-risk/trust-subprocessor-old.png",
    });
    mocks.updateTrustSubprocessor.mockRejectedValue(
      new Error("db write failed"),
    );

    const result = await saveTrustSubprocessorAction(
      undefined,
      formDataWith({
        id: "sub-1",
        name: "Subprocessor",
        logoFile: testFile("logo.png", minimalPng, "image/png"),
      }),
    );

    expect(result).toMatchObject({ ok: false, message: "errors.saveFailed" });
    const newKey = lastSavedKey();
    expect(mocks.storageDelete).toHaveBeenCalledTimes(1);
    expect(mocks.storageDelete).toHaveBeenCalledWith(newKey);
    expect(mocks.storageDelete).not.toHaveBeenCalledWith(
      "mitch-risk/trust-subprocessor-old.png",
    );
  });

  it("does not delete the committed subprocessor logo when audit logging fails", async () => {
    mocks.getTrustSubprocessor.mockResolvedValue({
      id: "sub-1",
      logoKey: "mitch-risk/trust-subprocessor-old.png",
    });
    mocks.updateTrustSubprocessor.mockResolvedValue({ id: "sub-1" });
    mocks.getCurrentUser.mockResolvedValue({ id: "user-1" });
    mocks.logAudit.mockRejectedValue(new Error("audit failed"));

    const result = await saveTrustSubprocessorAction(
      undefined,
      formDataWith({
        id: "sub-1",
        name: "Subprocessor",
        logoFile: testFile("logo.png", minimalPng, "image/png"),
      }),
    );

    expect(result).toMatchObject({
      ok: true,
      message: "errors.subprocessorSaved",
    });
    const newKey = lastSavedKey();
    expect(mocks.storageDelete).toHaveBeenCalledTimes(1);
    expect(mocks.storageDelete).toHaveBeenCalledWith(
      "mitch-risk/trust-subprocessor-old.png",
    );
    expect(mocks.storageDelete).not.toHaveBeenCalledWith(newKey);
  });

  it("clears an existing badge image and removes its stored file", async () => {
    mocks.getTrustBadge.mockResolvedValue({
      id: "badge-1",
      imageKey: "mitch-risk/trust-badge-old.png",
      issuedDate: null,
      expiresDate: null,
    });
    mocks.updateTrustBadge.mockResolvedValue({ id: "badge-1" });

    const result = await saveTrustBadgeAction(
      undefined,
      formDataWith({
        id: "badge-1",
        title: "Badge",
        removeImage: "on",
      }),
    );

    expect(result).toMatchObject({ ok: true, message: "errors.badgeSaved" });
    expect(mocks.updateTrustBadge).toHaveBeenCalledWith(
      "badge-1",
      expect.objectContaining({ title: "Badge" }),
      { imageKey: "" },
    );
    expect(mocks.storageDelete).toHaveBeenCalledTimes(1);
    expect(mocks.storageDelete).toHaveBeenCalledWith(
      "mitch-risk/trust-badge-old.png",
    );
  });

  it("clears an existing subprocessor logo and removes its stored file", async () => {
    mocks.getTrustSubprocessor.mockResolvedValue({
      id: "sub-1",
      logoKey: "mitch-risk/trust-subprocessor-old.png",
    });
    mocks.updateTrustSubprocessor.mockResolvedValue({ id: "sub-1" });

    const result = await saveTrustSubprocessorAction(
      undefined,
      formDataWith({
        id: "sub-1",
        name: "Subprocessor",
        removeLogo: "on",
      }),
    );

    expect(result).toMatchObject({
      ok: true,
      message: "errors.subprocessorSaved",
    });
    expect(mocks.updateTrustSubprocessor).toHaveBeenCalledWith(
      "sub-1",
      expect.objectContaining({ name: "Subprocessor" }),
      { logoKey: "" },
    );
    expect(mocks.storageDelete).toHaveBeenCalledTimes(1);
    expect(mocks.storageDelete).toHaveBeenCalledWith(
      "mitch-risk/trust-subprocessor-old.png",
    );
  });

  it("validates a replacement document file before updating metadata", async () => {
    mocks.getTrustDocument.mockResolvedValue({ title: "Document" });

    const result = await saveTrustDocumentAction(
      undefined,
      formDataWith({
        id: "doc-1",
        title: "Updated title",
        category: "POLICY",
        published: true,
        file: testFile(
          "invalid.pdf",
          Buffer.from("not a pdf"),
          "application/pdf",
        ),
      }),
    );

    expect(result).toMatchObject({ ok: false, field: "file" });
    expect(mocks.updateTrustDocument).not.toHaveBeenCalled();
    expect(mocks.updateTrustDocumentWithFile).not.toHaveBeenCalled();
    expect(mocks.storageSave).not.toHaveBeenCalled();
  });

  it("removes the new document file when the DB transaction fails", async () => {
    mocks.getTrustDocument.mockResolvedValue({ title: "Document" });
    mocks.updateTrustDocumentWithFile.mockRejectedValue(
      new Error("transaction failed"),
    );

    const result = await saveTrustDocumentAction(
      undefined,
      formDataWith({
        id: "doc-1",
        title: "Document",
        category: "POLICY",
        published: true,
        file: testFile("policy.pdf", minimalPdf, "application/pdf"),
      }),
    );

    expect(result).toMatchObject({ ok: false, message: "errors.saveFailed" });
    const newKey = lastSavedKey();
    expect(mocks.storageDelete).toHaveBeenCalledTimes(1);
    expect(mocks.storageDelete).toHaveBeenCalledWith(newKey);
  });

  it("returns section save success when audit logging fails", async () => {
    mocks.updateTrustSection.mockResolvedValue({ id: "section-1" });
    mocks.getCurrentUser.mockResolvedValue({ id: "user-1" });
    mocks.logAudit.mockRejectedValue(new Error("audit failed"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const result = await saveTrustSectionAction(
        undefined,
        formDataWith({ id: "section-1", title: "Policies" }),
      );
      expect(result).toMatchObject({
        ok: true,
        message: "errors.sectionSaved",
      });
      expect(mocks.updateTrustSection).toHaveBeenCalledTimes(1);
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("skips mutations, audit, and revalidation for missing deletes or no-op moves", async () => {
    mocks.getTrustSection.mockResolvedValue(null);
    mocks.getTrustBadge.mockResolvedValue(null);
    mocks.moveTrustSection.mockResolvedValue(false);
    mocks.moveTrustBadge.mockResolvedValue(false);
    mocks.getCurrentUser.mockResolvedValue({ id: "user-1" });

    await deleteTrustSectionAction(formDataWith({ id: "missing" }));
    await deleteTrustBadgeAction(formDataWith({ id: "missing" }));
    await moveTrustSectionAction(
      formDataWith({ id: "section-1", direction: "up" }),
    );
    await moveTrustBadgeAction(
      formDataWith({ id: "badge-1", direction: "down" }),
    );

    expect(mocks.deleteTrustSection).not.toHaveBeenCalled();
    expect(mocks.deleteTrustBadge).not.toHaveBeenCalled();
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it("completes section and badge delete/move actions when audit logging fails", async () => {
    mocks.getTrustSection.mockResolvedValue({ id: "section-1", title: "X" });
    mocks.deleteTrustSection.mockResolvedValue(undefined);
    mocks.moveTrustSection.mockResolvedValue(true);
    mocks.getTrustBadge.mockResolvedValue({ id: "badge-1", title: "Badge" });
    mocks.deleteTrustBadge.mockResolvedValue(undefined);
    mocks.moveTrustBadge.mockResolvedValue(true);
    mocks.getCurrentUser.mockResolvedValue({ id: "user-1" });
    mocks.logAudit.mockRejectedValue(new Error("audit failed"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      await expect(
        deleteTrustSectionAction(formDataWith({ id: "section-1" })),
      ).resolves.toBeUndefined();
      await expect(
        moveTrustSectionAction(
          formDataWith({ id: "section-1", direction: "up" }),
        ),
      ).resolves.toBeUndefined();
      await expect(
        deleteTrustBadgeAction(formDataWith({ id: "badge-1" })),
      ).resolves.toBeUndefined();
      await expect(
        moveTrustBadgeAction(
          formDataWith({ id: "badge-1", direction: "down" }),
        ),
      ).resolves.toBeUndefined();
      expect(mocks.deleteTrustSection).toHaveBeenCalledTimes(1);
      expect(mocks.moveTrustSection).toHaveBeenCalledTimes(1);
      expect(mocks.deleteTrustBadge).toHaveBeenCalledTimes(1);
      expect(mocks.moveTrustBadge).toHaveBeenCalledTimes(1);
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("keeps the committed document file when audit logging fails", async () => {
    mocks.getTrustDocument.mockResolvedValue({ title: "Document" });
    mocks.updateTrustDocumentWithFile.mockResolvedValue(undefined);
    mocks.getCurrentUser.mockResolvedValue({ id: "user-1" });
    mocks.logAudit.mockRejectedValue(new Error("audit failed"));

    const result = await saveTrustDocumentAction(
      undefined,
      formDataWith({
        id: "doc-1",
        title: "Document",
        category: "POLICY",
        published: true,
        file: testFile("policy.pdf", minimalPdf, "application/pdf"),
      }),
    );

    expect(result).toMatchObject({ ok: true, message: "errors.documentSaved" });
    const newKey = lastSavedKey();
    expect(mocks.storageDelete).not.toHaveBeenCalledWith(newKey);
    expect(mocks.storageDelete).not.toHaveBeenCalled();
  });
});
