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

const bulkMocks = vi.hoisted(() => ({
  sendEmail: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  requirePermission: vi.fn(async () => ({
    id: "bulk-send-test-actor",
    roleId: "bulk-send-test-role",
    permissions: [],
  })),
  getCurrentUser: vi.fn(async () => ({ id: "bulk-send-test-actor" })),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: bulkMocks.revalidatePath,
}));

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

vi.mock("@/lib/db/audit", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/audit")>();
  return {
    ...actual,
    logAudit: bulkMocks.logAudit,
  };
});

vi.mock("@/lib/email/mailer", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/email/mailer")>();
  return {
    ...actual,
    sendEmail: bulkMocks.sendEmail,
  };
});

import { sendBulkAssessmentsAction } from "@/lib/actions/assessments";
import { AUDIT_ACTIONS } from "@/lib/db/audit";
import {
  addQuestion,
  addSection,
  createTemplate,
  publishTemplate,
} from "@/lib/db/templates";
import { prisma } from "@/lib/prisma";
import { type QuestionInput } from "@/lib/schemas/template";

const PREFIX = `Bulk Send Test ${randomUUID()}`;

let templateId = "";
let vendorAId = "";
let vendorBId = "";

function formDataWith(fields: Record<string, string | string[]>) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (Array.isArray(value)) {
      for (const entry of value) {
        formData.append(key, entry);
      }
    } else {
      formData.set(key, value);
    }
  }
  return formData;
}

function buildQuestion(): QuestionInput {
  return {
    text: "Do you enforce MFA?",
    type: "YES_NO",
    helpText: "",
    riskWeight: "HIGH",
    required: true,
    options: [],
    expectedAnswer: "YES",
    conditionalLogic: { match: "all", rules: [] },
    controlIds: [],
  };
}

async function cleanup() {
  await prisma.assessment.deleteMany({
    where: { vendor: { name: { startsWith: PREFIX } } },
  });
  await prisma.template.deleteMany({ where: { name: { startsWith: PREFIX } } });
  await prisma.vendor.deleteMany({ where: { name: { startsWith: PREFIX } } });
}

beforeAll(async () => {
  await cleanup();
  const template = await createTemplate({
    name: `${PREFIX} Template`,
    description: "",
  });
  const section = await addSection(template.id, "General");
  await addQuestion(section.id, buildQuestion());
  await publishTemplate(template.id);
  templateId = template.id;

  const vendorA = await prisma.vendor.create({
    data: {
      name: `${PREFIX} Vendor A`,
      contactEmail: "bulk-vendor-a@example.test",
    },
    select: { id: true },
  });
  vendorAId = vendorA.id;
  const vendorB = await prisma.vendor.create({
    data: {
      name: `${PREFIX} Vendor B`,
      contactEmail: "bulk-vendor-b@example.test",
    },
    select: { id: true },
  });
  vendorBId = vendorB.id;
});

beforeEach(async () => {
  await prisma.assessment.deleteMany({
    where: { vendor: { name: { startsWith: PREFIX } } },
  });
  bulkMocks.sendEmail.mockReset();
  bulkMocks.sendEmail.mockResolvedValue({
    ok: true,
    subject: "Invite",
    notificationLogId: "log",
  });
  bulkMocks.logAudit.mockReset();
  bulkMocks.revalidatePath.mockReset();
});

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("sendBulkAssessmentsAction", () => {
  it("deduplicates vendor ids and sends one assessment per vendor", async () => {
    const result = await sendBulkAssessmentsAction(
      undefined,
      formDataWith({
        templateId,
        dueDate: "2030-01-15",
        reviewerId: "",
        vendorIds: [vendorAId, vendorAId, vendorBId],
      }),
    );

    expect(result).toMatchObject({
      ok: true,
      sent: 2,
      skipped: 0,
      emailFailed: 0,
    });
    expect(
      await prisma.assessment.count({ where: { vendorId: vendorAId } }),
    ).toBe(1);
    expect(
      await prisma.assessment.count({ where: { vendorId: vendorBId } }),
    ).toBe(1);
    expect(bulkMocks.sendEmail).toHaveBeenCalledTimes(2);
    expect(bulkMocks.logAudit).toHaveBeenCalledWith(
      "bulk-send-test-actor",
      AUDIT_ACTIONS.CREATE_ASSESSMENT,
      "Assessment",
      expect.any(String),
    );
    expect(bulkMocks.logAudit).toHaveBeenCalledWith(
      "bulk-send-test-actor",
      AUDIT_ACTIONS.SEND_ASSESSMENT,
      "Assessment",
      expect.any(String),
    );
  });

  it("returns the sent vendor ids for partial bulk sends", async () => {
    const result = await sendBulkAssessmentsAction(
      undefined,
      formDataWith({
        templateId,
        dueDate: "",
        reviewerId: "",
        vendorIds: [vendorAId, "missing-vendor-id"],
      }),
    );

    expect(result).toMatchObject({
      ok: true,
      sent: 1,
      skipped: 1,
      sentVendorIds: [vendorAId],
    });
  });

  it("rejects a published template with no questions before creating drafts", async () => {
    const emptyTemplate = await prisma.template.create({
      data: {
        name: `${PREFIX} Empty Template`,
        description: "",
        status: "PUBLISHED",
      },
      select: { id: true },
    });
    const result = await sendBulkAssessmentsAction(
      undefined,
      formDataWith({
        templateId: emptyTemplate.id,
        dueDate: "",
        reviewerId: "",
        vendorIds: [vendorAId, vendorBId],
      }),
    );
    expect(result).toEqual({ ok: false, message: "invalidInput" });
    expect(
      await prisma.assessment.count({ where: { vendorId: vendorAId } }),
    ).toBe(0);
    expect(
      await prisma.assessment.count({ where: { vendorId: vendorBId } }),
    ).toBe(0);
  });

  it("rejects an invalid due date before creating anything", async () => {
    const result = await sendBulkAssessmentsAction(
      undefined,
      formDataWith({
        templateId,
        dueDate: "not-a-date",
        reviewerId: "",
        vendorIds: [vendorAId],
      }),
    );
    expect(result).toEqual({ ok: false, message: "invalidDueDate" });
    expect(
      await prisma.assessment.count({ where: { vendorId: vendorAId } }),
    ).toBe(0);
  });

  it("rejects a portal password over 72 bytes before creating assessments", async () => {
    const result = await sendBulkAssessmentsAction(
      undefined,
      formDataWith({
        templateId,
        dueDate: "",
        reviewerId: "",
        portalPassword: "é".repeat(40),
        vendorIds: [vendorAId, vendorBId],
      }),
    );
    expect(result).toEqual({ ok: false, message: "passwordTooLong" });
    expect(
      await prisma.assessment.count({ where: { vendorId: vendorAId } }),
    ).toBe(0);
    expect(
      await prisma.assessment.count({ where: { vendorId: vendorBId } }),
    ).toBe(0);
    expect(bulkMocks.sendEmail).not.toHaveBeenCalled();
    expect(bulkMocks.logAudit).not.toHaveBeenCalled();
  });

  it("maps the unassigned reviewer sentinel to no reviewer", async () => {
    const result = await sendBulkAssessmentsAction(
      undefined,
      formDataWith({
        templateId,
        dueDate: "",
        reviewerId: "__unassigned__",
        vendorIds: [vendorAId],
      }),
    );
    expect(result).toMatchObject({ ok: true, sent: 1 });
    const assessment = await prisma.assessment.findFirstOrThrow({
      where: { vendorId: vendorAId },
      select: { reviewerId: true },
    });
    expect(assessment.reviewerId).toBeNull();
  });

  it("rejects an unknown reviewer before creating anything", async () => {
    const result = await sendBulkAssessmentsAction(
      undefined,
      formDataWith({
        templateId,
        dueDate: "",
        reviewerId: "no-such-reviewer",
        vendorIds: [vendorAId],
      }),
    );
    expect(result).toEqual({ ok: false, message: "invalidInput" });
    expect(
      await prisma.assessment.count({ where: { vendorId: vendorAId } }),
    ).toBe(0);
  });

  it("returns ok false when no vendor can be sent to", async () => {
    const result = await sendBulkAssessmentsAction(
      undefined,
      formDataWith({
        templateId,
        dueDate: "",
        reviewerId: "",
        vendorIds: ["missing-vendor-id"],
      }),
    );
    expect(result).toMatchObject({ ok: false, sent: 0, skipped: 1 });
    expect(bulkMocks.sendEmail).not.toHaveBeenCalled();
  });

  it("rejects more than the bulk vendor limit", async () => {
    const vendorIds = Array.from(
      { length: 501 },
      (_value, index) => `vendor-${index}`,
    );
    const result = await sendBulkAssessmentsAction(
      undefined,
      formDataWith({
        templateId,
        dueDate: "",
        reviewerId: "",
        vendorIds,
      }),
    );
    expect(result).toEqual({ ok: false, message: "invalidInput" });
    expect(bulkMocks.sendEmail).not.toHaveBeenCalled();
  });

  it("counts a failed email result as an email failure", async () => {
    bulkMocks.sendEmail.mockResolvedValueOnce({
      ok: false,
      subject: "Invite",
      notificationLogId: "log",
    });
    const result = await sendBulkAssessmentsAction(
      undefined,
      formDataWith({
        templateId,
        dueDate: "",
        reviewerId: "",
        vendorIds: [vendorAId],
      }),
    );
    expect(result).toMatchObject({
      ok: true,
      sent: 1,
      emailFailed: 1,
    });
    const assessment = await prisma.assessment.findFirstOrThrow({
      where: { vendorId: vendorAId },
    });
    expect(assessment.portalRecipients).toEqual([]);
  });
});
