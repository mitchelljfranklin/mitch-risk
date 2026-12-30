import "dotenv/config";

import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";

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
const PORTAL_UPLOAD_RATE_LIMIT_FILE = "e2e/.portal-upload-ratelimit-original";
const PORTAL_SUBMIT_RATE_LIMIT_FILE = "e2e/.portal-submit-ratelimit-original";
const PORTAL_COMMENT_RATE_LIMIT_FILE = "e2e/.portal-comment-ratelimit-original";
const PORTAL_PASSWORD_RATE_LIMIT_FILE =
  "e2e/.portal-password-ratelimit-original";
const SCHEDULER_FILE = "e2e/.scheduler-original";

const RATE_LIMIT_SNAPSHOTS = [
  { field: "loginRateLimitPerMin", file: RATE_LIMIT_FILE },
  { field: "portalPageLoadsPerMin", file: PORTAL_RATE_LIMIT_FILE },
  { field: "portalUploadsPerMin", file: PORTAL_UPLOAD_RATE_LIMIT_FILE },
  { field: "portalSubmitPerMin", file: PORTAL_SUBMIT_RATE_LIMIT_FILE },
  { field: "portalCommentPerMin", file: PORTAL_COMMENT_RATE_LIMIT_FILE },
  {
    field: "portalPasswordAttemptsPerMin",
    file: PORTAL_PASSWORD_RATE_LIMIT_FILE,
  },
] as const;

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

function readStaleSnapshot(file: string): string | null {
  if (!existsSync(file)) return null;
  const value = readFileSync(file, "utf8").trim();
  unlinkSync(file);
  return value;
}

function parseStalePositiveLimit(value: string | null): number | null {
  if (!value) return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function parseStaleBoolean(value: string | null): boolean | null {
  if (value === "true") return true;
  if (value === "false") return false;
  return null;
}

export default async function globalSetup() {
  // The suite signs in and loads portal pages many times from one IP; raise
  // those throttles so the per-IP limiters don't fail unrelated tests. The
  // original values are persisted for global-teardown to restore. If a prior
  // run was interrupted, reuse its stale snapshots as the baseline instead of
  // treating the already-mutated test settings as originals.
  const storedAssessmentSettings = await getAssessmentSettings();
  const assessmentSettings = { ...storedAssessmentSettings };
  for (const snapshot of RATE_LIMIT_SNAPSHOTS) {
    const stale = parseStalePositiveLimit(readStaleSnapshot(snapshot.file));
    if (stale !== null) {
      assessmentSettings[snapshot.field] = stale;
    }
    writeFileSync(
      snapshot.file,
      String(assessmentSettings[snapshot.field]),
      "utf8",
    );
  }
  await updateAssessmentSettings({
    ...assessmentSettings,
    loginRateLimitPerMin: 1000,
    portalPageLoadsPerMin: 1000,
    portalUploadsPerMin: 1000,
    portalSubmitPerMin: 1000,
    portalCommentPerMin: 1000,
    portalPasswordAttemptsPerMin: 1000,
  });

  const storedCronSettings = await getCronSettings();
  const staleScheduler = parseStaleBoolean(readStaleSnapshot(SCHEDULER_FILE));
  const cronSettings = {
    ...storedCronSettings,
    internalSchedulerEnabled:
      staleScheduler ?? storedCronSettings.internalSchedulerEnabled,
  };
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
