import { randomUUID } from "node:crypto";

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const storageMocks = vi.hoisted(() => ({
  save: vi.fn(),
  delete: vi.fn(),
}));
const auditMocks = vi.hoisted(() => ({ logAudit: vi.fn() }));

vi.mock("@/lib/auth", () => ({
  requirePermission: vi.fn(async () => ({
    id: "responsibility-test-actor",
    roleId: "responsibility-test-role",
    permissions: [],
  })),
  getCurrentUser: vi.fn(async () => null),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

vi.mock("@/lib/storage", () => ({
  storage: {
    save: storageMocks.save,
    delete: storageMocks.delete,
  },
}));

vi.mock("@/lib/db/audit", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/audit")>();
  return { ...actual, logAudit: auditMocks.logAudit };
});

import { getCurrentUser } from "@/lib/auth";
import {
  removeResponsibilityAttachment,
  updateResponsibilityAction,
} from "@/lib/actions/customer-responsibility";
import { prisma } from "@/lib/prisma";

const PREFIX = "customer-responsibility-actions-test";
const COMPLETED_AT = new Date("2025-01-15T10:00:00.000Z");
const minimalPdf = Buffer.from("%PDF-1.4\n", "utf8");

let vendorId = "";
let otherVendorId = "";

function formDataWith(fields: Record<string, string>) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    formData.set(key, value);
  }
  return formData;
}

async function createAction(overrides: {
  vendorId: string;
  status?: "PENDING" | "IN_PROGRESS" | "COMPLETED" | "NOT_APPLICABLE";
  completedAt?: Date | null;
  notes?: string | null;
  assignedToId?: string | null;
}) {
  return prisma.customerResponsibilityAction.create({
    data: {
      vendorId: overrides.vendorId,
      controlCode: `CTRL-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      frameworkName: "Test Framework",
      controlTitle: "Test control",
      status: overrides.status ?? "PENDING",
      completedAt: overrides.completedAt ?? null,
      notes: overrides.notes ?? null,
      assignedToId: overrides.assignedToId ?? null,
    },
  });
}

beforeAll(async () => {
  const vendor = await prisma.vendor.create({
    data: {
      name: `${PREFIX} Vendor`,
      contactEmail: "responsibility-actions@example.test",
    },
    select: { id: true },
  });
  vendorId = vendor.id;
  const otherVendor = await prisma.vendor.create({
    data: {
      name: `${PREFIX} Other Vendor`,
      contactEmail: "responsibility-actions-other@example.test",
    },
    select: { id: true },
  });
  otherVendorId = otherVendor.id;
});

beforeEach(() => {
  storageMocks.save.mockReset();
  storageMocks.save.mockResolvedValue(undefined);
  storageMocks.delete.mockReset();
  storageMocks.delete.mockResolvedValue(undefined);
  auditMocks.logAudit.mockReset();
  vi.mocked(getCurrentUser).mockResolvedValue(null);
});

afterAll(async () => {
  const actions = await prisma.customerResponsibilityAction.findMany({
    where: { vendorId: { in: [vendorId, otherVendorId] } },
    select: { id: true },
  });
  await prisma.attachment.deleteMany({
    where: {
      entityType: "CustomerResponsibilityAction",
      entityId: { in: actions.map((action) => action.id) },
    },
  });
  await prisma.vendor.deleteMany({
    where: { id: { in: [vendorId, otherVendorId] } },
  });
  await prisma.$disconnect();
});

describe("customer responsibility actions", () => {
  it("rejects updating an action through another vendor's id", async () => {
    const action = await createAction({ vendorId });

    const result = await updateResponsibilityAction(
      undefined,
      formDataWith({
        actionId: action.id,
        vendorId: otherVendorId,
        status: "COMPLETED",
        notes: "Should not save",
      }),
    );

    expect(result).toEqual({ ok: false, message: "errors.missingFields" });
    const unchanged =
      await prisma.customerResponsibilityAction.findUniqueOrThrow({
        where: { id: action.id },
      });
    expect(unchanged.status).toBe("PENDING");
    expect(unchanged.notes).toBeNull();
    expect(unchanged.completedAt).toBeNull();
  });

  it("rejects removing an attachment through another vendor's id", async () => {
    const action = await createAction({ vendorId });
    const attachment = await prisma.attachment.create({
      data: {
        entityType: "CustomerResponsibilityAction",
        entityId: action.id,
        fileName: "protected.pdf",
        storageKey: `${PREFIX}/protected.pdf`,
        mimeType: "application/pdf",
        sizeBytes: 6,
      },
    });

    await removeResponsibilityAttachment(
      formDataWith({ attachmentId: attachment.id, vendorId: otherVendorId }),
    );

    expect(
      await prisma.attachment.findUnique({ where: { id: attachment.id } }),
    ).not.toBeNull();
    expect(storageMocks.delete).not.toHaveBeenCalled();

    await removeResponsibilityAttachment(
      formDataWith({ attachmentId: attachment.id, vendorId }),
    );
    expect(
      await prisma.attachment.findUnique({ where: { id: attachment.id } }),
    ).toBeNull();
    expect(storageMocks.delete).toHaveBeenCalledWith(attachment.storageKey);
  });

  it("cleans up stored evidence and returns missingFields when the action disappears before save", async () => {
    const action = await createAction({ vendorId });
    storageMocks.save.mockImplementationOnce(async () => {
      await prisma.customerResponsibilityAction.delete({
        where: { id: action.id },
      });
    });
    const formData = formDataWith({
      actionId: action.id,
      vendorId,
      status: "COMPLETED",
      notes: "Action disappeared",
    });
    formData.set(
      "attachmentFile",
      new File([new Uint8Array(minimalPdf)], "evidence.pdf", {
        type: "application/pdf",
      }),
    );

    const result = await updateResponsibilityAction(undefined, formData);

    expect(result).toEqual({
      ok: false,
      message: "errors.missingFields",
    });
    expect(storageMocks.save).toHaveBeenCalledTimes(1);
    const savedKey = storageMocks.save.mock.calls[0]?.[0];
    expect(storageMocks.delete).toHaveBeenCalledWith(savedKey);
    expect(
      await prisma.attachment.count({
        where: {
          entityType: "CustomerResponsibilityAction",
          entityId: action.id,
        },
      }),
    ).toBe(0);
  });

  it("handles concurrent responsibility attachment removals without errors or duplicate storage deletes", async () => {
    const action = await createAction({ vendorId });
    const attachment = await prisma.attachment.create({
      data: {
        entityType: "CustomerResponsibilityAction",
        entityId: action.id,
        fileName: "race.pdf",
        storageKey: `${PREFIX}/race.pdf`,
        mimeType: "application/pdf",
        sizeBytes: 6,
      },
    });
    const form = formDataWith({
      attachmentId: attachment.id,
      vendorId,
    });

    await Promise.all([
      removeResponsibilityAttachment(form),
      removeResponsibilityAttachment(form),
    ]);

    expect(
      await prisma.attachment.findUnique({ where: { id: attachment.id } }),
    ).toBeNull();
    expect(storageMocks.delete).toHaveBeenCalledTimes(1);
  });

  it("preserves completedAt when saving an already completed action", async () => {
    const action = await createAction({
      vendorId,
      status: "COMPLETED",
      completedAt: COMPLETED_AT,
    });

    const result = await updateResponsibilityAction(
      undefined,
      formDataWith({
        actionId: action.id,
        vendorId,
        status: "COMPLETED",
        notes: "Updated note",
      }),
    );

    expect(result).toEqual({ ok: true, message: "errors.saved" });
    const updated = await prisma.customerResponsibilityAction.findUniqueOrThrow(
      {
        where: { id: action.id },
      },
    );
    expect(updated.notes).toBe("Updated note");
    expect(updated.completedAt?.toISOString()).toBe(COMPLETED_AT.toISOString());
  });

  it("sets completedAt on completion and clears it when leaving completed", async () => {
    const action = await createAction({ vendorId, status: "IN_PROGRESS" });

    const completed = await updateResponsibilityAction(
      undefined,
      formDataWith({
        actionId: action.id,
        vendorId,
        status: "COMPLETED",
      }),
    );
    expect(completed).toEqual({ ok: true, message: "errors.saved" });
    const afterComplete =
      await prisma.customerResponsibilityAction.findUniqueOrThrow({
        where: { id: action.id },
      });
    expect(afterComplete.completedAt).toBeInstanceOf(Date);

    const reopened = await updateResponsibilityAction(
      undefined,
      formDataWith({
        actionId: action.id,
        vendorId,
        status: "IN_PROGRESS",
      }),
    );
    expect(reopened).toEqual({ ok: true, message: "errors.saved" });
    const afterReopen =
      await prisma.customerResponsibilityAction.findUniqueOrThrow({
        where: { id: action.id },
      });
    expect(afterReopen.completedAt).toBeNull();
  });

  it("bounds responsibility notes and rejects oversized notes without mutating", async () => {
    const action = await createAction({ vendorId });

    const tooLong = await updateResponsibilityAction(
      undefined,
      formDataWith({
        actionId: action.id,
        vendorId,
        status: "COMPLETED",
        notes: "x".repeat(5001),
      }),
    );
    expect(tooLong).toEqual({
      ok: false,
      message: "errors.notesTooLong",
    });
    const unchanged =
      await prisma.customerResponsibilityAction.findUniqueOrThrow({
        where: { id: action.id },
      });
    expect(unchanged.status).toBe("PENDING");
    expect(unchanged.notes).toBeNull();

    const boundaryNotes = "y".repeat(5000);
    const boundary = await updateResponsibilityAction(
      undefined,
      formDataWith({
        actionId: action.id,
        vendorId,
        status: "COMPLETED",
        notes: boundaryNotes,
      }),
    );
    expect(boundary).toEqual({ ok: true, message: "errors.saved" });
    const saved = await prisma.customerResponsibilityAction.findUniqueOrThrow({
      where: { id: action.id },
    });
    expect(saved.notes).toBe(boundaryNotes);
  });

  it("saves valid attachment uploads with the action update", async () => {
    const action = await createAction({ vendorId });
    const formData = formDataWith({
      actionId: action.id,
      vendorId,
      status: "COMPLETED",
      notes: "Evidence attached",
    });
    formData.set(
      "attachmentFile",
      new File([new Uint8Array(minimalPdf)], "evidence.pdf", {
        type: "application/pdf",
      }),
    );

    const result = await updateResponsibilityAction(undefined, formData);

    expect(result).toEqual({ ok: true, message: "errors.saved" });
    expect(storageMocks.save).toHaveBeenCalledTimes(1);
    const updated = await prisma.customerResponsibilityAction.findUniqueOrThrow(
      {
        where: { id: action.id },
      },
    );
    expect(updated.status).toBe("COMPLETED");
    expect(updated.notes).toBe("Evidence attached");
    expect(updated.completedAt).toBeInstanceOf(Date);
    const attachments = await prisma.attachment.findMany({
      where: {
        entityType: "CustomerResponsibilityAction",
        entityId: action.id,
      },
    });
    expect(attachments).toHaveLength(1);
    expect(attachments[0]?.fileName).toBe("evidence.pdf");
    expect(attachments[0]?.storageKey).toMatch(
      /^mitch-risk\/responsibility-[0-9a-f]+\.pdf$/,
    );
  });

  it("allows editing an action that remains assigned to a disabled user", async () => {
    const role = await prisma.role.findFirstOrThrow({ select: { id: true } });
    const disabledUser = await prisma.user.create({
      data: {
        name: "Disabled Assignee",
        email: `${PREFIX}-disabled-${randomUUID()}@example.test`,
        passwordHash: "",
        roleId: role.id,
        disabled: true,
      },
      select: { id: true },
    });
    try {
      const action = await createAction({
        vendorId,
        assignedToId: disabledUser.id,
      });
      const result = await updateResponsibilityAction(
        undefined,
        formDataWith({
          actionId: action.id,
          vendorId,
          status: "COMPLETED",
          assignedToId: disabledUser.id,
          notes: "Still assigned to the disabled owner",
        }),
      );
      expect(result).toEqual({ ok: true, message: "errors.saved" });
      const updated =
        await prisma.customerResponsibilityAction.findUniqueOrThrow({
          where: { id: action.id },
        });
      expect(updated.status).toBe("COMPLETED");
      expect(updated.assignedToId).toBe(disabledUser.id);
      expect(updated.notes).toBe("Still assigned to the disabled owner");
    } finally {
      await prisma.user.deleteMany({ where: { id: disabledUser.id } });
    }
  });

  it("keeps action updates successful when audit logging fails", async () => {
    const action = await createAction({ vendorId });
    auditMocks.logAudit.mockRejectedValueOnce(new Error("audit down"));
    vi.mocked(getCurrentUser).mockResolvedValueOnce({
      id: "responsibility-test-actor",
    } as never);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const result = await updateResponsibilityAction(
        undefined,
        formDataWith({
          actionId: action.id,
          vendorId,
          status: "COMPLETED",
          notes: "Saved despite audit failure",
        }),
      );

      expect(result).toEqual({ ok: true, message: "errors.saved" });
      const updated =
        await prisma.customerResponsibilityAction.findUniqueOrThrow({
          where: { id: action.id },
        });
      expect(updated.status).toBe("COMPLETED");
      expect(updated.notes).toBe("Saved despite audit failure");
      expect(auditMocks.logAudit).toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("returns an error for an invalid attachment without mutating the action", async () => {
    const action = await createAction({ vendorId });
    const formData = formDataWith({
      actionId: action.id,
      vendorId,
      status: "COMPLETED",
    });
    formData.set(
      "attachmentFile",
      new File(["not a pdf"], "evidence.pdf", { type: "application/pdf" }),
    );

    const result = await updateResponsibilityAction(undefined, formData);

    expect(result).toEqual({ ok: false, message: "errors.uploadFailed" });
    const unchanged =
      await prisma.customerResponsibilityAction.findUniqueOrThrow({
        where: { id: action.id },
      });
    expect(unchanged.status).toBe("PENDING");
    expect(unchanged.completedAt).toBeNull();
    expect(storageMocks.save).not.toHaveBeenCalled();
    expect(
      await prisma.attachment.count({
        where: {
          entityType: "CustomerResponsibilityAction",
          entityId: action.id,
        },
      }),
    ).toBe(0);
  });

  it("rejects a dangerous attachment mime type without saving", async () => {
    const action = await createAction({ vendorId });
    const formData = formDataWith({
      actionId: action.id,
      vendorId,
      status: "COMPLETED",
    });
    formData.set(
      "attachmentFile",
      new File([new Uint8Array(minimalPdf)], "evidence.pdf", {
        type: "text/html",
      }),
    );

    const result = await updateResponsibilityAction(undefined, formData);

    expect(result).toEqual({ ok: false, message: "errors.uploadFailed" });
    expect(storageMocks.save).not.toHaveBeenCalled();
    const unchanged =
      await prisma.customerResponsibilityAction.findUniqueOrThrow({
        where: { id: action.id },
      });
    expect(unchanged.status).toBe("PENDING");
  });

  it("returns an error when attachment storage fails without mutating the action", async () => {
    const action = await createAction({ vendorId });
    storageMocks.save.mockRejectedValueOnce(new Error("storage unavailable"));
    const formData = formDataWith({
      actionId: action.id,
      vendorId,
      status: "COMPLETED",
    });
    formData.set(
      "attachmentFile",
      new File([new Uint8Array(minimalPdf)], "evidence.pdf", {
        type: "application/pdf",
      }),
    );

    const result = await updateResponsibilityAction(undefined, formData);

    expect(result).toEqual({ ok: false, message: "errors.uploadFailed" });
    const unchanged =
      await prisma.customerResponsibilityAction.findUniqueOrThrow({
        where: { id: action.id },
      });
    expect(unchanged.status).toBe("PENDING");
    expect(unchanged.completedAt).toBeNull();
    expect(
      await prisma.attachment.count({
        where: {
          entityType: "CustomerResponsibilityAction",
          entityId: action.id,
        },
      }),
    ).toBe(0);
  });
});
