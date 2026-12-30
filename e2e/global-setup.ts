import "dotenv/config";

import { writeFileSync } from "node:fs";

import { createAssessment, sendAssessment } from "@/lib/db/assessments";
import { convergeSystemRolePermissions, getRoleByName } from "@/lib/db/roles";
import {
  addQuestion,
  addSection,
  createTemplate,
  publishTemplate,
} from "@/lib/db/templates";
import { createUser } from "@/lib/db/users";
import { createVendor } from "@/lib/db/vendors";
import { SYSTEM_ROLE_NAMES } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { type QuestionInput } from "@/lib/schemas/template";
import {
  getAssessmentSettings,
  getCronSettings,
  updateAssessmentSettings,
  updateCronSettings,
} from "@/lib/settings";

const E2E_VENDOR = "E2E Vendor";
const E2E_TEMPLATE = "E2E Template";
const TOKEN_FILE = "e2e/.portal-token";
const RATE_LIMIT_FILE = "e2e/.ratelimit-original";
const PORTAL_RATE_LIMIT_FILE = "e2e/.portal-ratelimit-original";
const SCHEDULER_FILE = "e2e/.scheduler-original";

export const E2E_VIEWER_EMAIL = "e2e-viewer@example.test";
export const E2E_VIEWER_PASSWORD = "viewer-password-12345";
export const E2E_ADMIN_EMAIL = "e2e-admin@example.test";
export const E2E_ADMIN_PASSWORD = "admin-password-12345";
export const E2E_REVIEWER_EMAIL = "e2e-reviewer@example.test";
export const E2E_REVIEWER_PASSWORD = "reviewer-password-12345";

function buildQuestion(
  overrides: Partial<QuestionInput> & Pick<QuestionInput, "text" | "type">,
): QuestionInput {
  return {
    helpText: "",
    riskWeight: "MEDIUM",
    required: true,
    options: [],
    expectedAnswer: "",
    conditionalLogic: { match: "all", rules: [] },
    controlIds: [],
    ...overrides,
  };
}

export default async function globalSetup() {
  // The suite signs in and loads portal pages many times from one IP; raise
  // those throttles so the per-IP limiters don't fail unrelated tests. The
  // original values are persisted for global-teardown to restore.
  const assessmentSettings = await getAssessmentSettings();
  writeFileSync(
    RATE_LIMIT_FILE,
    String(assessmentSettings.loginRateLimitPerMin),
    "utf8",
  );
  writeFileSync(
    PORTAL_RATE_LIMIT_FILE,
    String(assessmentSettings.portalPageLoadsPerMin),
    "utf8",
  );
  await updateAssessmentSettings({
    ...assessmentSettings,
    loginRateLimitPerMin: 1000,
    portalPageLoadsPerMin: 1000,
  });

  const cronSettings = await getCronSettings();
  writeFileSync(
    SCHEDULER_FILE,
    String(cronSettings.internalSchedulerEnabled),
    "utf8",
  );
  await updateCronSettings({
    ...cronSettings,
    internalSchedulerEnabled: false,
  });

  await prisma.vendor.deleteMany({ where: { name: E2E_VENDOR } });
  // Sweep paging-test vendors left behind if a run was killed before cleanup.
  await prisma.vendor.deleteMany({
    where: { name: { startsWith: "E2E Paging " } },
  });
  await prisma.template.deleteMany({
    where: {
      OR: [
        { name: E2E_TEMPLATE },
        { name: { startsWith: "E2E Published Template " } },
        { name: { startsWith: "E2E Draft Template " } },
      ],
    },
  });

  await convergeSystemRolePermissions();
  const viewerRole = await getRoleByName(SYSTEM_ROLE_NAMES.VIEWER);
  if (!viewerRole) {
    throw new Error("Viewer role not found during e2e setup.");
  }
  await prisma.user.deleteMany({ where: { email: E2E_VIEWER_EMAIL } });
  await createUser({
    name: "E2E Viewer",
    email: E2E_VIEWER_EMAIL,
    password: E2E_VIEWER_PASSWORD,
    roleId: viewerRole.id,
  });

  const adminRole = await getRoleByName(SYSTEM_ROLE_NAMES.ADMIN);
  if (!adminRole) {
    throw new Error("Admin role not found during e2e setup.");
  }
  await prisma.user.deleteMany({ where: { email: E2E_ADMIN_EMAIL } });
  await createUser({
    name: "E2E Admin",
    email: E2E_ADMIN_EMAIL,
    password: E2E_ADMIN_PASSWORD,
    roleId: adminRole.id,
  });

  const reviewerRole = await getRoleByName(SYSTEM_ROLE_NAMES.REVIEWER);
  if (!reviewerRole) {
    throw new Error("Reviewer role not found during e2e setup.");
  }
  await prisma.user.deleteMany({ where: { email: E2E_REVIEWER_EMAIL } });
  await createUser({
    name: "E2E Reviewer",
    email: E2E_REVIEWER_EMAIL,
    password: E2E_REVIEWER_PASSWORD,
    roleId: reviewerRole.id,
  });

  const template = await createTemplate({
    name: E2E_TEMPLATE,
    description: "",
  });
  const section = await addSection(template.id, "General");
  await addQuestion(
    section.id,
    buildQuestion({
      text: "Do you enforce MFA?",
      type: "YES_NO",
      expectedAnswer: "YES",
    }),
  );
  await addQuestion(
    section.id,
    buildQuestion({ text: "Describe your access policy", type: "FREE_TEXT" }),
  );
  await addQuestion(
    section.id,
    buildQuestion({
      text: "Attach your policy document",
      type: "FILE_UPLOAD",
      required: false,
    }),
  );
  await publishTemplate(template.id);

  const vendor = await createVendor({
    name: E2E_VENDOR,
    contactName: "",
    contactEmail: "e2e@example.test",
    tier: "",
    website: "",
    notes: "",
  });
  const assessment = await createAssessment(vendor.id, {
    title: "E2E Assessment",
    templateId: template.id,
    dueDate: "",
    reviewerId: "",
  });
  const { accessToken } = await sendAssessment(assessment.id);
  writeFileSync(TOKEN_FILE, accessToken, "utf8");

  await prisma.$disconnect();
}
