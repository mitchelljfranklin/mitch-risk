import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({
  requirePermission: vi.fn(async () => ({
    id: "attach-evidence-actor",
    roleId: "attach-evidence-role",
    permissions: ["vendors:edit", "assessments:view"],
  })),
  getCurrentUser: vi.fn(async () => null),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

vi.mock("@/lib/db/audit", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/audit")>();
  return { ...actual, logAudit: vi.fn() };
});

import { revalidatePath } from "next/cache";

import { attachEvidenceToCertificationAction } from "@/lib/actions/vendors";
import { createVendor, deleteVendor } from "@/lib/db/vendors";
import { prisma } from "@/lib/prisma";
import { storage } from "@/lib/storage";
import { toManagedStorageKey } from "@/lib/storage/keys";

const PREFIX = "attach-evidence-action-test";
let vendorId = "";
let assessmentId = "";
let evidenceId = "";
let evidenceStorageKey = "";

function formDataWith(fields: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    formData.set(key, value);
  }
  return formData;
}

beforeAll(async () => {
  const vendor = await createVendor({
    name: `${PREFIX} Vendor`,
    contactName: "",
    contactEmail: "attach-evidence@example.test",
    tier: "",
    website: "",
    notes: "",
  });
  vendorId = vendor.id;

  const assessment = await prisma.assessment.create({
    data: {
      vendorId,
      title: `${PREFIX} Assessment`,
    },
  });
  assessmentId = assessment.id;

  evidenceStorageKey = toManagedStorageKey(
    `${PREFIX}/evidence-${Date.now()}.pdf`,
  );
  await storage.save(evidenceStorageKey, Buffer.from("%PDF-1.4\n"));

  const evidence = await prisma.evidence.create({
    data: {
      assessmentId,
      fileName: "evidence.pdf",
      storageKey: evidenceStorageKey,
      mimeType: "application/pdf",
      sizeBytes: 9,
    },
  });
  evidenceId = evidence.id;
});

afterAll(async () => {
  if (vendorId) {
    await deleteVendor(vendorId);
  }
  if (evidenceStorageKey) {
    await storage.delete(evidenceStorageKey).catch(() => undefined);
  }
  await prisma.$disconnect();
});

describe("attachEvidenceToCertificationAction", () => {
  it("attaches evidence as a general vendor attachment without revalidating", async () => {
    vi.mocked(revalidatePath).mockClear();

    const result = await attachEvidenceToCertificationAction(
      undefined,
      formDataWith({
        evidenceId,
        attachType: "general",
        displayName: "General evidence",
        notes: "Vendor note",
      }),
    );

    expect(result.ok).toBe(true);
    const attachment = await prisma.attachment.findFirst({
      where: {
        entityType: "Vendor",
        entityId: vendorId,
        displayName: "General evidence",
      },
    });
    expect(attachment).not.toBeNull();
    expect(attachment?.notes).toBe("Vendor note");
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("attaches evidence as a certification without revalidating", async () => {
    vi.mocked(revalidatePath).mockClear();

    const result = await attachEvidenceToCertificationAction(
      undefined,
      formDataWith({
        evidenceId,
        attachType: "certification",
        name: "ISO 27001",
        expiresDate: "2030-01-01",
        displayName: "Certification evidence",
      }),
    );

    expect(result.ok).toBe(true);
    const certification = await prisma.vendorCertification.findFirst({
      where: { vendorId, name: "ISO 27001" },
    });
    expect(certification).not.toBeNull();
    const attachment = await prisma.attachment.findFirst({
      where: {
        entityType: "VendorCertification",
        entityId: certification?.id ?? "",
        displayName: "Certification evidence",
      },
    });
    expect(attachment).not.toBeNull();
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
