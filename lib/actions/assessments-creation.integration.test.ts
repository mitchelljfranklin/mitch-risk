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
  actor: null as {
    id: string;
    roleId: string;
    permissions: string[];
  } | null,
}));

vi.mock("@/lib/auth", () => ({
  requirePermission: vi.fn(async (permission: string) => {
    if (!authState.actor) {
      throw new Error("Test actor not configured.");
    }
    if (!authState.actor.permissions.includes(permission)) {
      throw new Error(`forbidden:${permission}`);
    }
    return authState.actor;
  }),
  getCurrentUser: vi.fn(async () => authState.actor),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

import {
  createAndStartSelfAssessmentAction,
  createAssessmentAction,
  sendBulkAssessmentsAction,
} from "@/lib/actions/assessments";
import {
  addQuestion,
  addSection,
  createTemplate,
  publishTemplate,
} from "@/lib/db/templates";
import { prisma } from "@/lib/prisma";
import { PERMISSIONS } from "@/lib/permissions";
import { type QuestionInput } from "@/lib/schemas/template";

const PREFIX = `Assessment Creation ${randomUUID()}`;
const EMAIL_PREFIX = `assessment-creation-${randomUUID()}`;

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

function formDataWith(fields: Record<string, string | string[]>): FormData {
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

async function cleanupData() {
  await prisma.assessment.deleteMany({
    where: { title: { startsWith: PREFIX } },
  });
  await prisma.template.deleteMany({
    where: { name: { startsWith: PREFIX } },
  });
}

async function cleanup() {
  await cleanupData();
  await prisma.vendor.deleteMany({
    where: { name: { startsWith: PREFIX } },
  });
  await prisma.user.deleteMany({
    where: { email: { startsWith: EMAIL_PREFIX } },
  });
  await prisma.role.deleteMany({ where: { name: { startsWith: PREFIX } } });
}

let actorUserId = "";
let actorRoleId = "";
let vendorId = "";
let internalVendorId = "";
let internalVendorExisted = false;
let createdInternalVendorId = "";

beforeAll(async () => {
  await cleanup();
  const role = await prisma.role.create({
    data: {
      name: `${PREFIX} Role`,
      permissions: [
        PERMISSIONS.ASSESSMENTS_CREATE,
        PERMISSIONS.ASSESSMENTS_EDIT,
        PERMISSIONS.VENDORS_VIEW,
      ],
    },
  });
  actorRoleId = role.id;
  const actor = await prisma.user.create({
    data: {
      name: `${PREFIX} Actor`,
      email: `${EMAIL_PREFIX}@example.test`,
      passwordHash: "not-used-in-this-test",
      roleId: role.id,
    },
  });
  actorUserId = actor.id;
  const vendor = await prisma.vendor.create({
    data: {
      name: `${PREFIX} Vendor`,
      contactEmail: "assessment-creation@example.test",
    },
  });
  vendorId = vendor.id;
  const internal = await prisma.vendor.findFirst({
    where: { name: "My Organization" },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  internalVendorExisted = Boolean(internal);
  if (internal) {
    internalVendorId = internal.id;
  }
});

beforeEach(async () => {
  await cleanupData();
  authState.actor = {
    id: actorUserId,
    roleId: actorRoleId,
    permissions: [
      PERMISSIONS.ASSESSMENTS_CREATE,
      PERMISSIONS.ASSESSMENTS_EDIT,
      PERMISSIONS.VENDORS_VIEW,
    ],
  };
});

afterAll(async () => {
  await cleanup();
  if (!internalVendorExisted && createdInternalVendorId) {
    await prisma.vendor.deleteMany({
      where: { id: createdInternalVendorId, assessments: { none: {} } },
    });
  }
  await prisma.$disconnect();
});

async function createPublishedTemplate(name: string) {
  const template = await createTemplate({ name, description: "" });
  const section = await addSection(template.id, "General");
  await addQuestion(section.id, buildQuestion());
  await publishTemplate(template.id);
  return template;
}

describe("assessment creation validation", () => {
  it("rejects missing vendors and draft templates", async () => {
    const draft = await createTemplate({
      name: `${PREFIX} Draft Template`,
      description: "",
    });
    const section = await addSection(draft.id, "General");
    await addQuestion(section.id, buildQuestion());

    const missingVendor = await createAssessmentAction(
      undefined,
      formDataWith({
        vendorId: "missing-vendor",
        title: `${PREFIX} Missing Vendor`,
        templateId: draft.id,
        dueDate: "",
        reviewerId: "",
      }),
    );
    expect(missingVendor).toEqual({ error: "vendorRequired" });

    const draftTemplate = await createAssessmentAction(
      undefined,
      formDataWith({
        vendorId,
        title: `${PREFIX} Draft Template`,
        templateId: draft.id,
        dueDate: "",
        reviewerId: "",
      }),
    );
    expect(draftTemplate).toEqual({ error: "invalidInput" });
    expect(
      await prisma.assessment.count({
        where: { title: { startsWith: PREFIX } },
      }),
    ).toBe(0);
  });

  it("rejects draft templates for bulk send", async () => {
    const draft = await createTemplate({
      name: `${PREFIX} Bulk Draft`,
      description: "",
    });
    const result = await sendBulkAssessmentsAction(
      undefined,
      formDataWith({
        templateId: draft.id,
        dueDate: "",
        reviewerId: "",
        vendorIds: [vendorId],
      }),
    );
    expect(result).toEqual({ ok: false, message: "errors.noTemplate" });
    expect(
      await prisma.assessment.count({
        where: { title: { startsWith: PREFIX } },
      }),
    ).toBe(0);
  });

  it("requires create and edit permissions and ignores posted vendor for self-assessment", async () => {
    const template = await createPublishedTemplate(
      `${PREFIX} Self Assessment Template`,
    );
    const title = `${PREFIX} Self Assessment ${Date.now()}`;

    authState.actor = {
      id: actorUserId,
      roleId: actorRoleId,
      permissions: [PERMISSIONS.ASSESSMENTS_CREATE],
    };
    await expect(
      createAndStartSelfAssessmentAction(
        formDataWith({
          vendorId,
          title,
          templateId: template.id,
          dueDate: "",
        }),
      ),
    ).rejects.toThrow("forbidden:assessments:edit");
    expect(await prisma.assessment.count({ where: { title } })).toBe(0);

    authState.actor = {
      id: actorUserId,
      roleId: actorRoleId,
      permissions: [
        PERMISSIONS.ASSESSMENTS_CREATE,
        PERMISSIONS.ASSESSMENTS_EDIT,
        PERMISSIONS.VENDORS_VIEW,
      ],
    };
    const result = await createAndStartSelfAssessmentAction(
      formDataWith({
        vendorId,
        title,
        templateId: template.id,
        dueDate: "",
      }),
    );
    expect(result?.ok).toBe(true);
    expect(result?.portalUrl).toContain("/portal/");

    const created = await prisma.assessment.findFirst({
      where: { title },
      select: { vendorId: true, vendor: { select: { name: true } } },
    });
    expect(created).not.toBeNull();
    expect(created?.vendorId).not.toBe(vendorId);
    expect(created?.vendor.name).toBe("My Organization");
    if (internalVendorId) {
      expect(created?.vendorId).toBe(internalVendorId);
    } else {
      createdInternalVendorId = created!.vendorId;
    }
  });

  it("rejects draft templates for self-assessment", async () => {
    const draft = await createTemplate({
      name: `${PREFIX} Self Draft`,
      description: "",
    });
    const result = await createAndStartSelfAssessmentAction(
      formDataWith({
        vendorId,
        title: `${PREFIX} Draft Self`,
        templateId: draft.id,
        dueDate: "",
      }),
    );
    expect(result).toEqual({ error: "invalidInput" });
  });
});
