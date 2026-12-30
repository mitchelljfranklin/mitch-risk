import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  getCurrentUser: vi.fn(),
  revalidatePath: vi.fn(),
  getTranslations: vi.fn(),
  logAudit: vi.fn(),
  getCertification: vi.fn(),
  saveCertificationWithAttachment: vi.fn(),
  deleteCertification: vi.fn(),
  storageSave: vi.fn(),
  storageDelete: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  requirePermission: mocks.requirePermission,
  getCurrentUser: mocks.getCurrentUser,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

vi.mock("next-intl/server", () => ({
  getTranslations: mocks.getTranslations,
}));

vi.mock("@/lib/db/audit", () => ({
  logAudit: mocks.logAudit,
  AUDIT_ACTIONS: {
    UPDATE_CERTIFICATION: "UPDATE_CERTIFICATION",
    CREATE_CERTIFICATION: "CREATE_CERTIFICATION",
    DELETE_CERTIFICATION: "DELETE_CERTIFICATION",
    UPDATE_VENDOR: "UPDATE_VENDOR",
  },
}));

vi.mock("@/lib/db/certifications", () => ({
  getCertification: mocks.getCertification,
  saveCertificationWithAttachment: mocks.saveCertificationWithAttachment,
  deleteCertification: mocks.deleteCertification,
}));

vi.mock("@/lib/db/frameworks", () => ({
  listFrameworksWithSharedControls: vi.fn(async () => []),
}));

vi.mock("@/lib/storage", () => ({
  storage: {
    save: mocks.storageSave,
    delete: mocks.storageDelete,
  },
}));

import {
  deleteCertificationAction,
  saveCertificationAction,
} from "@/lib/actions/certifications";

function certificationForm(file?: File): FormData {
  const formData = new FormData();
  formData.set("vendorId", "vendor-1");
  formData.set("name", "SOC 2 Type II");
  formData.set("issuer", "");
  formData.set("issuedDate", "");
  formData.set("expiresDate", "2030-01-01");
  formData.set("notes", "");
  if (file) {
    formData.set("attachmentFile", file);
  }
  return formData;
}

const minimalPdf = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF",
  "utf8",
);

beforeEach(() => {
  for (const mock of Object.values(mocks)) {
    mock.mockReset();
  }
  mocks.requirePermission.mockResolvedValue(undefined);
  mocks.getCurrentUser.mockResolvedValue(null);
  mocks.getTranslations.mockResolvedValue((key: string) => key);
  mocks.storageSave.mockResolvedValue(undefined);
  mocks.storageDelete.mockResolvedValue(undefined);
  mocks.saveCertificationWithAttachment.mockResolvedValue({
    id: "cert-1",
    created: true,
    removedAttachmentKeys: [],
    frameworkName: null,
  });
});

describe("certification attachment lifecycle", () => {
  it("rejects dangerous MIME types before storing or saving", async () => {
    const file = new File([new Uint8Array(minimalPdf)], "certificate.pdf", {
      type: "text/html",
    });

    const result = await saveCertificationAction(
      undefined,
      certificationForm(file),
    );

    expect(result).toEqual({ ok: false, message: "errors.fileType" });
    expect(mocks.storageSave).not.toHaveBeenCalled();
    expect(mocks.saveCertificationWithAttachment).not.toHaveBeenCalled();
  });

  it("returns an error without mutating records when storage save fails", async () => {
    mocks.storageSave.mockRejectedValue(new Error("disk full"));
    const file = new File([new Uint8Array(minimalPdf)], "certificate.pdf", {
      type: "application/pdf",
    });

    const result = await saveCertificationAction(
      undefined,
      certificationForm(file),
    );

    expect(result).toEqual({
      ok: false,
      message: "errors.fileRecordFailed",
    });
    expect(mocks.saveCertificationWithAttachment).not.toHaveBeenCalled();
  });

  it("cleans up the stored file when the certification transaction fails", async () => {
    mocks.saveCertificationWithAttachment.mockRejectedValue(
      new Error("db failed"),
    );
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const file = new File([new Uint8Array(minimalPdf)], "certificate.pdf", {
      type: "application/pdf",
    });

    try {
      const result = await saveCertificationAction(
        undefined,
        certificationForm(file),
      );
      expect(result).toEqual({ ok: false, message: "errors.saveFailed" });
      expect(mocks.storageSave).toHaveBeenCalledTimes(1);
      const stagedKey = mocks.storageSave.mock.calls[0]?.[0];
      expect(typeof stagedKey).toBe("string");
      expect(mocks.storageDelete).toHaveBeenCalledWith(stagedKey);
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("returns success when audit logging fails after the transaction commits", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: "user-1" });
    mocks.logAudit.mockRejectedValue(new Error("audit failed"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const file = new File([new Uint8Array(minimalPdf)], "certificate.pdf", {
      type: "application/pdf",
    });

    try {
      const result = await saveCertificationAction(
        undefined,
        certificationForm(file),
      );
      expect(result).toEqual({ ok: true, message: "errors.saved" });
      expect(mocks.saveCertificationWithAttachment).toHaveBeenCalledTimes(1);
      expect(mocks.storageDelete).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("deletes storage files for responsibility attachments removed by a framework change", async () => {
    mocks.saveCertificationWithAttachment.mockResolvedValue({
      id: "cert-1",
      created: false,
      removedAttachmentKeys: ["mitch-risk/stale-evidence.pdf"],
      frameworkName: null,
    });
    const result = await saveCertificationAction(
      undefined,
      certificationForm(),
    );
    expect(result).toEqual({ ok: true, message: "errors.saved" });
    expect(mocks.storageDelete).toHaveBeenCalledWith(
      "mitch-risk/stale-evidence.pdf",
    );
  });

  it("records certification framework changes in the update audit", async () => {
    mocks.getCertification.mockResolvedValue({
      id: "cert-1",
      vendorId: "vendor-1",
      name: "SOC 2 Type II",
      issuer: null,
      issuedDate: null,
      expiresDate: new Date("2030-01-01T00:00:00.000Z"),
      notes: null,
      frameworkName: "SOC 2",
    });
    mocks.saveCertificationWithAttachment.mockResolvedValue({
      id: "cert-1",
      created: false,
      removedAttachmentKeys: [],
      frameworkName: "ISO 27001",
    });
    mocks.getCurrentUser.mockResolvedValue({ id: "user-1" });
    const formData = certificationForm();
    formData.set("certificationId", "cert-1");
    formData.set("frameworkName", "ISO 27001");

    const result = await saveCertificationAction(undefined, formData);

    expect(result).toEqual({ ok: true, message: "errors.saved" });
    expect(mocks.logAudit).toHaveBeenCalledWith(
      "user-1",
      "UPDATE_CERTIFICATION",
      "VendorCertification",
      "cert-1",
      expect.objectContaining({
        changes: expect.arrayContaining(["frameworkName"]),
        values: expect.objectContaining({
          frameworkName: { from: "SOC 2", to: "ISO 27001" },
        }),
      }),
    );
  });

  it("does not audit certification deletion when the row disappeared before delete", async () => {
    mocks.getCertification.mockResolvedValue({
      id: "cert-1",
      vendorId: "vendor-1",
      name: "SOC 2",
    });
    mocks.deleteCertification.mockResolvedValue(null);
    mocks.getCurrentUser.mockResolvedValue({ id: "user-1" });
    const formData = new FormData();
    formData.set("certificationId", "cert-1");

    await expect(deleteCertificationAction(formData)).resolves.toBeUndefined();

    expect(mocks.logAudit).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("completes certification deletion when audit logging fails", async () => {
    mocks.getCertification.mockResolvedValue({
      id: "cert-1",
      vendorId: "vendor-1",
      name: "SOC 2",
    });
    mocks.deleteCertification.mockResolvedValue([]);
    mocks.getCurrentUser.mockResolvedValue({ id: "user-1" });
    mocks.logAudit.mockRejectedValue(new Error("audit failed"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const formData = new FormData();
      formData.set("certificationId", "cert-1");
      await expect(
        deleteCertificationAction(formData),
      ).resolves.toBeUndefined();
      expect(mocks.deleteCertification).toHaveBeenCalledWith("cert-1");
      expect(mocks.revalidatePath).toHaveBeenCalledWith("/vendors/vendor-1");
    } finally {
      errorSpy.mockRestore();
    }
  });
});
