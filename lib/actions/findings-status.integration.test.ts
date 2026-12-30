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

const authState = vi.hoisted(() => ({
  actor: {
    id: "finding-status-actor",
    roleId: "finding-status-role",
    permissions: ["assessments:review"],
  },
}));

const dispatchWebhookMock = vi.hoisted(() => vi.fn(async () => undefined));
const auditMocks = vi.hoisted(() => ({ logAudit: vi.fn() }));

vi.mock("@/lib/auth", () => ({
  requirePermission: vi.fn(async () => authState.actor),
}));

vi.mock("@/lib/webhooks", () => ({
  dispatchWebhook: dispatchWebhookMock,
}));

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

vi.mock("@/lib/db/audit", () => ({
  logAudit: auditMocks.logAudit,
  AUDIT_ACTIONS: { UPDATE_FINDING: "UPDATE_FINDING" },
}));

import {
  bulkUpdateFindingStatusesAction,
  updateFindingStatusAction,
} from "@/lib/actions/findings";
import { prisma } from "@/lib/prisma";

const PREFIX = `Finding Status Actions ${randomUUID()}`;
const EMAIL_PREFIX = `finding-status-${randomUUID()}`;

async function cleanupData() {
  await prisma.vendor.deleteMany({ where: { name: { startsWith: PREFIX } } });
}

async function cleanup() {
  await cleanupData();
  await prisma.user.deleteMany({
    where: { email: { startsWith: EMAIL_PREFIX } },
  });
  await prisma.role.deleteMany({ where: { name: { startsWith: PREFIX } } });
}

beforeAll(async () => {
  await cleanup();
  const role = await prisma.role.create({
    data: {
      name: `${PREFIX} Role`,
      permissions: ["assessments:review"],
    },
  });
  const actor = await prisma.user.create({
    data: {
      name: `${PREFIX} Actor`,
      email: `${EMAIL_PREFIX}@example.test`,
      passwordHash: "not-used-in-this-test",
      roleId: role.id,
    },
  });
  authState.actor = {
    id: actor.id,
    roleId: role.id,
    permissions: ["assessments:review"],
  };
});

beforeEach(async () => {
  dispatchWebhookMock.mockClear();
  auditMocks.logAudit.mockReset();
  await cleanupData();
});

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

function formDataWith(fields: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    formData.set(key, value);
  }
  return formData;
}

describe("bulk finding status action", () => {
  it("preserves notes and dispatches webhooks only for OPEN transitions", async () => {
    const vendor = await prisma.vendor.create({
      data: {
        name: `${PREFIX} Vendor`,
        contactEmail: "finding-status@example.test",
      },
    });
    const assessment = await prisma.assessment.create({
      data: { vendorId: vendor.id, title: `${PREFIX} Assessment` },
    });
    const openFinding = await prisma.finding.create({
      data: {
        assessmentId: assessment.id,
        severity: "HIGH",
        status: "OPEN",
        title: "Open finding",
        description: "Fixture",
        controlCodes: [],
      },
    });
    const existingResolvedAt = new Date("2026-05-01T09:00:00.000Z");
    const resolvedFinding = await prisma.finding.create({
      data: {
        assessmentId: assessment.id,
        severity: "MEDIUM",
        status: "REMEDIATED",
        title: "Resolved finding",
        description: "Fixture",
        controlCodes: [],
        resolutionNote: "Existing note",
        resolvedAt: existingResolvedAt,
      },
    });

    const result = await bulkUpdateFindingStatusesAction(
      undefined,
      formDataWith({
        findingIds: JSON.stringify([openFinding.id, resolvedFinding.id]),
        status: "REMEDIATED",
      }),
    );

    expect(result?.ok).toBe(true);
    const storedOpen = await prisma.finding.findUniqueOrThrow({
      where: { id: openFinding.id },
    });
    expect(storedOpen.status).toBe("REMEDIATED");
    expect(storedOpen.resolvedAt).not.toBeNull();

    const storedResolved = await prisma.finding.findUniqueOrThrow({
      where: { id: resolvedFinding.id },
    });
    expect(storedResolved.resolutionNote).toBe("Existing note");
    expect(storedResolved.resolvedAt).toEqual(existingResolvedAt);

    expect(dispatchWebhookMock).toHaveBeenCalledTimes(1);
    expect(dispatchWebhookMock).toHaveBeenCalledWith(
      "FINDING_RESOLVED",
      expect.objectContaining({
        findingId: openFinding.id,
        status: "REMEDIATED",
      }),
    );
    expect(dispatchWebhookMock).not.toHaveBeenCalledWith(
      "FINDING_RESOLVED",
      expect.objectContaining({ findingId: resolvedFinding.id }),
    );
  });

  it("updates a large bulk selection efficiently and skips removed findings", async () => {
    const vendor = await prisma.vendor.create({
      data: {
        name: `${PREFIX} Bulk Vendor`,
        contactEmail: "finding-bulk@example.test",
      },
    });
    const assessment = await prisma.assessment.create({
      data: { vendorId: vendor.id, title: `${PREFIX} Bulk Assessment` },
    });
    await prisma.finding.createMany({
      data: Array.from({ length: 120 }, (_, index) => ({
        assessmentId: assessment.id,
        severity: "MEDIUM" as const,
        status: "OPEN" as const,
        title: `Bulk finding ${index}`,
        description: "Fixture",
        controlCodes: [],
      })),
    });
    const findings = await prisma.finding.findMany({
      where: { assessmentId: assessment.id },
      select: { id: true },
    });
    const missingId = "missing-finding-id";

    const result = await bulkUpdateFindingStatusesAction(
      undefined,
      formDataWith({
        findingIds: JSON.stringify([
          ...findings.map((finding) => finding.id),
          missingId,
        ]),
        status: "RISK_ACCEPTED",
        resolutionNote: "Accepted risk note",
      }),
    );

    expect(result?.ok).toBe(true);
    expect(result?.message).toContain("errors.updated");
    expect(result?.message).toContain("errors.alreadyRemoved");
    const stored = await prisma.finding.findMany({
      where: { assessmentId: assessment.id },
      select: { status: true, resolutionNote: true, resolvedAt: true },
    });
    expect(stored).toHaveLength(120);
    expect(
      stored.every(
        (finding) =>
          finding.status === "RISK_ACCEPTED" &&
          finding.resolutionNote === "Accepted risk note" &&
          finding.resolvedAt !== null,
      ),
    ).toBe(true);
  });

  it("skips audit writes for unchanged findings and logs only real changes", async () => {
    const vendor = await prisma.vendor.create({
      data: {
        name: `${PREFIX} Audit Vendor`,
        contactEmail: "finding-audit@example.test",
      },
    });
    const assessment = await prisma.assessment.create({
      data: { vendorId: vendor.id, title: `${PREFIX} Audit Assessment` },
    });
    const finding = await prisma.finding.create({
      data: {
        assessmentId: assessment.id,
        severity: "HIGH",
        status: "OPEN",
        title: "Audit finding",
        description: "Fixture",
        controlCodes: [],
        resolutionNote: "Existing note",
      },
    });

    const unchanged = await updateFindingStatusAction(
      undefined,
      formDataWith({
        findingId: finding.id,
        status: "OPEN",
        resolutionNote: "Existing note",
      }),
    );
    expect(unchanged).toEqual({ ok: true, message: "saved" });
    expect(auditMocks.logAudit).not.toHaveBeenCalled();

    const noteChanged = await updateFindingStatusAction(
      undefined,
      formDataWith({
        findingId: finding.id,
        status: "OPEN",
        resolutionNote: "Updated note",
      }),
    );
    expect(noteChanged).toEqual({ ok: true, message: "saved" });
    expect(auditMocks.logAudit).toHaveBeenCalledTimes(1);
    expect(auditMocks.logAudit).toHaveBeenCalledWith(
      authState.actor.id,
      "UPDATE_FINDING",
      "Finding",
      finding.id,
      expect.objectContaining({
        changes: ["resolutionNote"],
        resolutionNote: "Updated note",
        values: {
          resolutionNote: { from: "Existing note", to: "Updated note" },
        },
      }),
    );

    auditMocks.logAudit.mockClear();
    const bulkUnchanged = await bulkUpdateFindingStatusesAction(
      undefined,
      formDataWith({
        findingIds: JSON.stringify([finding.id]),
        status: "OPEN",
        resolutionNote: "Updated note",
      }),
    );
    expect(bulkUnchanged?.ok).toBe(true);
    expect(auditMocks.logAudit).not.toHaveBeenCalled();
  });

  it("keeps a finding status change successful when audit logging fails", async () => {
    const vendor = await prisma.vendor.create({
      data: {
        name: `${PREFIX} Audit Failure Vendor`,
        contactEmail: "finding-audit-failure@example.test",
      },
    });
    const assessment = await prisma.assessment.create({
      data: {
        vendorId: vendor.id,
        title: `${PREFIX} Audit Failure Assessment`,
      },
    });
    const finding = await prisma.finding.create({
      data: {
        assessmentId: assessment.id,
        severity: "MEDIUM",
        status: "OPEN",
        title: "Audit failure finding",
        description: "Fixture",
        controlCodes: [],
      },
    });
    auditMocks.logAudit.mockRejectedValueOnce(new Error("audit down"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const result = await updateFindingStatusAction(
        undefined,
        formDataWith({ findingId: finding.id, status: "REMEDIATED" }),
      );
      expect(result).toEqual({ ok: true, message: "saved" });
      const stored = await prisma.finding.findUniqueOrThrow({
        where: { id: finding.id },
      });
      expect(stored.status).toBe("REMEDIATED");
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("rejects malformed, non-string, and oversized finding selections and notes", async () => {
    const vendor = await prisma.vendor.create({
      data: {
        name: `${PREFIX} Validation Vendor`,
        contactEmail: "finding-validation@example.test",
      },
    });
    const assessment = await prisma.assessment.create({
      data: { vendorId: vendor.id, title: `${PREFIX} Validation Assessment` },
    });
    const finding = await prisma.finding.create({
      data: {
        assessmentId: assessment.id,
        severity: "HIGH",
        status: "OPEN",
        title: "Validation finding",
        description: "Fixture",
        controlCodes: [],
      },
    });

    for (const findingIds of ["{bad", JSON.stringify([]), "123"]) {
      const result = await bulkUpdateFindingStatusesAction(
        undefined,
        formDataWith({ findingIds, status: "REMEDIATED" }),
      );
      expect(result?.ok).toBe(false);
    }

    const invalidIds = await bulkUpdateFindingStatusesAction(
      undefined,
      formDataWith({ findingIds: JSON.stringify([123]), status: "REMEDIATED" }),
    );
    expect(invalidIds).toEqual({
      ok: false,
      message: "errors.invalidSelection",
    });

    const oversizedIds = await bulkUpdateFindingStatusesAction(
      undefined,
      formDataWith({
        findingIds: JSON.stringify(Array.from({ length: 501 }, () => "id")),
        status: "REMEDIATED",
      }),
    );
    expect(oversizedIds).toEqual({
      ok: false,
      message: "errors.invalidSelection",
    });

    const longNote = await bulkUpdateFindingStatusesAction(
      undefined,
      formDataWith({
        findingIds: JSON.stringify([finding.id]),
        status: "REMEDIATED",
        resolutionNote: "a".repeat(2001),
      }),
    );
    expect(longNote).toEqual({
      ok: false,
      message: "errors.invalidSelection",
    });
    expect(
      await prisma.finding.findUniqueOrThrow({ where: { id: finding.id } }),
    ).toMatchObject({ status: "OPEN" });

    const singleLongNote = await updateFindingStatusAction(
      undefined,
      formDataWith({
        findingId: finding.id,
        status: "REMEDIATED",
        resolutionNote: "a".repeat(2001),
      }),
    );
    expect(singleLongNote).toEqual({
      ok: false,
      message: "invalid",
    });
    expect(
      await prisma.finding.findUniqueOrThrow({ where: { id: finding.id } }),
    ).toMatchObject({ status: "OPEN" });
  });
});
