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

const sendFailureState = vi.hoisted(() => ({ shouldFail: false }));

vi.mock("@/lib/db/assessments", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/assessments")>();
  return {
    ...actual,
    sendAssessment: vi.fn(
      async (assessmentId: string, portalPassword?: string) => {
        if (sendFailureState.shouldFail) {
          throw new Error("simulated send failure");
        }
        return actual.sendAssessment(assessmentId, portalPassword);
      },
    ),
  };
});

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
  generateLinkAction,
  sendBulkAssessmentsAction,
} from "@/lib/actions/assessments";
import { createAssessment, sendAssessment } from "@/lib/db/assessments";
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
  const internal = await prisma.vendor.findUnique({
    where: { internalKey: "internal" },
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
      PERMISSIONS.ASSESSMENTS_VIEW,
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

  it("rejects missing or disabled reviewers on create", async () => {
    const template = await createPublishedTemplate(
      `${PREFIX} Reviewer Validation Template`,
    );
    const title = `${PREFIX} Reviewer Validation`;
    const missingReviewer = await createAssessmentAction(
      undefined,
      formDataWith({
        vendorId,
        title,
        templateId: template.id,
        dueDate: "",
        reviewerId: "missing-reviewer",
      }),
    );
    expect(missingReviewer).toEqual({ error: "invalidInput" });

    const disabledReviewer = await prisma.user.create({
      data: {
        name: `${PREFIX} Disabled Reviewer`,
        email: `${EMAIL_PREFIX}-disabled-reviewer@example.test`,
        passwordHash: "not-used-in-this-test",
        roleId: actorRoleId,
        disabled: true,
      },
    });
    const disabledResult = await createAssessmentAction(
      undefined,
      formDataWith({
        vendorId,
        title,
        templateId: template.id,
        dueDate: "",
        reviewerId: disabledReviewer.id,
      }),
    );
    expect(disabledResult).toEqual({ error: "invalidInput" });
    expect(await prisma.assessment.count({ where: { title } })).toBe(0);

    const assignable = await prisma.user.create({
      data: {
        name: `${PREFIX} Assignable Reviewer`,
        email: `${EMAIL_PREFIX}-assignable-reviewer@example.test`,
        passwordHash: "not-used-in-this-test",
        roleId: actorRoleId,
      },
    });
    await expect(
      createAssessmentAction(
        undefined,
        formDataWith({
          vendorId,
          title,
          templateId: template.id,
          dueDate: "",
          reviewerId: assignable.id,
        }),
      ),
    ).rejects.toThrow(/^REDIRECT:\/assessments\//);
    expect(await prisma.assessment.count({ where: { title } })).toBe(1);
  });

  it("returns a success message instead of redirecting when the creator cannot view assessments", async () => {
    const template = await createPublishedTemplate(
      `${PREFIX} No View Template`,
    );
    authState.actor = {
      id: actorUserId,
      roleId: actorRoleId,
      permissions: [PERMISSIONS.ASSESSMENTS_CREATE, PERMISSIONS.VENDORS_VIEW],
    };
    const title = `${PREFIX} No View Assessment`;

    const result = await createAssessmentAction(
      undefined,
      formDataWith({
        vendorId,
        title,
        templateId: template.id,
        dueDate: "",
        reviewerId: "",
      }),
    );

    expect(result).toEqual({ ok: true, message: "created" });
    expect(await prisma.assessment.count({ where: { title } })).toBe(1);
  });

  it("maps the unassigned reviewer sentinel to no reviewer on create", async () => {
    const template = await createPublishedTemplate(
      `${PREFIX} Reviewer Sentinel Template`,
    );
    const title = `${PREFIX} Reviewer Sentinel Assessment`;
    await expect(
      createAssessmentAction(
        undefined,
        formDataWith({
          vendorId,
          title,
          templateId: template.id,
          dueDate: "",
          reviewerId: "__unassigned__",
        }),
      ),
    ).rejects.toThrow(/^REDIRECT:\/assessments\//);
    const created = await prisma.assessment.findFirstOrThrow({
      where: { title },
      select: { reviewerId: true },
    });
    expect(created.reviewerId).toBeNull();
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

    const createdAssessment = await prisma.assessment.findFirstOrThrow({
      where: { title },
      select: { id: true },
    });
    const auditActions = await prisma.auditLog.findMany({
      where: {
        entityType: "Assessment",
        entityId: createdAssessment.id,
        action: { in: ["CREATE_ASSESSMENT", "SEND_ASSESSMENT"] },
      },
      select: { action: true },
    });
    expect(auditActions.map((row) => row.action).sort()).toEqual([
      "CREATE_ASSESSMENT",
      "SEND_ASSESSMENT",
    ]);
  });

  it("removes the draft and skips audits when starting a self-assessment fails", async () => {
    const template = await createPublishedTemplate(
      `${PREFIX} Self Failure Template`,
    );
    const title = `${PREFIX} Self Failure ${Date.now()}`;
    sendFailureState.shouldFail = true;
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const result = await createAndStartSelfAssessmentAction(
        formDataWith({
          title,
          templateId: template.id,
          dueDate: "",
        }),
      );
      expect(result).toEqual({ error: "startFailed" });
      expect(await prisma.assessment.count({ where: { title } })).toBe(0);
      const audits = await prisma.auditLog.findMany({
        where: {
          entityType: "Assessment",
          action: { in: ["CREATE_ASSESSMENT", "SEND_ASSESSMENT"] },
          entityName: title,
        },
      });
      expect(audits).toHaveLength(0);
    } finally {
      sendFailureState.shouldFail = false;
      errorSpy.mockRestore();
    }
  });

  it("rejects published templates with no questions for self-assessment", async () => {
    const emptyTemplate = await prisma.template.create({
      data: {
        name: `${PREFIX} Empty Self Template`,
        description: "",
        status: "PUBLISHED",
      },
      select: { id: true },
    });
    const title = `${PREFIX} Empty Self ${Date.now()}`;
    const result = await createAndStartSelfAssessmentAction(
      formDataWith({
        title,
        templateId: emptyTemplate.id,
        dueDate: "",
      }),
    );
    expect(result).toEqual({ error: "invalidInput" });
    expect(await prisma.assessment.count({ where: { title } })).toBe(0);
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

  it("does not reuse a customer vendor named My Organization as the internal vendor", async () => {
    const template = await createPublishedTemplate(
      `${PREFIX} Identity Template`,
    );
    const decoy = await prisma.vendor.create({
      data: {
        name: "My Organization",
        contactEmail: `${EMAIL_PREFIX}-decoy@example.test`,
      },
    });
    const title = `${PREFIX} Identity Self ${Date.now()}`;
    try {
      const result = await createAndStartSelfAssessmentAction(
        formDataWith({
          vendorId: decoy.id,
          title,
          templateId: template.id,
          dueDate: "",
        }),
      );
      expect(result?.ok).toBe(true);
      const created = await prisma.assessment.findFirst({
        where: { title },
        select: { vendorId: true, vendor: { select: { internalKey: true } } },
      });
      expect(created?.vendorId).not.toBe(decoy.id);
      expect(created?.vendor.internalKey).toBe("internal");
      const untouchedDecoy = await prisma.vendor.findUnique({
        where: { id: decoy.id },
        select: { ownerId: true, contactEmail: true, internalKey: true },
      });
      expect(untouchedDecoy).toEqual({
        ownerId: null,
        contactEmail: `${EMAIL_PREFIX}-decoy@example.test`,
        internalKey: null,
      });
    } finally {
      await prisma.assessment.deleteMany({ where: { title } });
      await prisma.vendor.delete({ where: { id: decoy.id } });
    }
  });

  it("requires assessments:edit to generate a link-only portal token", async () => {
    const template = await createPublishedTemplate(
      `${PREFIX} Generate Link Template`,
    );
    const title = `${PREFIX} Generate Link Assessment`;
    const assessment = await createAssessment(vendorId, {
      title,
      templateId: template.id,
      dueDate: "",
      reviewerId: "",
    });
    authState.actor = {
      id: actorUserId,
      roleId: actorRoleId,
      permissions: [PERMISSIONS.ASSESSMENTS_CREATE],
    };
    await expect(
      generateLinkAction(formDataWith({ assessmentId: assessment.id })),
    ).rejects.toThrow("forbidden:assessments:edit");
    const unchanged = await prisma.assessment.findUnique({
      where: { id: assessment.id },
      select: { status: true, accessToken: true },
    });
    expect(unchanged).toEqual({ status: "DRAFT", accessToken: null });

    authState.actor = {
      id: actorUserId,
      roleId: actorRoleId,
      permissions: [
        PERMISSIONS.ASSESSMENTS_CREATE,
        PERMISSIONS.ASSESSMENTS_EDIT,
      ],
    };
    await generateLinkAction(formDataWith({ assessmentId: assessment.id }));
    const generated = await prisma.assessment.findUnique({
      where: { id: assessment.id },
      select: { status: true, accessToken: true },
    });
    expect(generated?.status).toBe("SENT");
    expect(generated?.accessToken).toBeTruthy();
  });

  it("refuses to send an assessment created from an unpublished template", async () => {
    const draft = await createTemplate({
      name: `${PREFIX} Unpublished Send`,
      description: "",
    });
    const title = `${PREFIX} Unpublished Send Assessment`;
    const assessment = await createAssessment(vendorId, {
      title,
      templateId: draft.id,
      dueDate: "",
      reviewerId: "",
    });
    await expect(sendAssessment(assessment.id)).rejects.toThrow(
      "Template is not published",
    );
    const unchanged = await prisma.assessment.findUnique({
      where: { id: assessment.id },
      select: { status: true, accessToken: true },
    });
    expect(unchanged).toEqual({ status: "DRAFT", accessToken: null });
  });

  it("concurrent self-assessment starts share one internal vendor", async () => {
    const template = await createPublishedTemplate(
      `${PREFIX} Concurrent Template`,
    );
    const suffix = Date.now();
    const titles = [
      `${PREFIX} Concurrent Self A ${suffix}`,
      `${PREFIX} Concurrent Self B ${suffix}`,
    ];
    try {
      const results = await Promise.all(
        titles.map((title) =>
          createAndStartSelfAssessmentAction(
            formDataWith({
              title,
              templateId: template.id,
              dueDate: "",
            }),
          ),
        ),
      );
      expect(results.every((result) => result?.ok)).toBe(true);
      const created = await prisma.assessment.findMany({
        where: { title: { in: titles } },
        select: { vendorId: true },
      });
      expect(created).toHaveLength(2);
      expect(new Set(created.map((row) => row.vendorId)).size).toBe(1);
      expect(
        await prisma.vendor.count({ where: { internalKey: "internal" } }),
      ).toBe(1);
    } finally {
      await prisma.assessment.deleteMany({
        where: { title: { in: titles } },
      });
    }
  });
});
