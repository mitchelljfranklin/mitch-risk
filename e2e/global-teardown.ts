import "dotenv/config";

import { existsSync, readFileSync, unlinkSync } from "node:fs";

import {
  getAssessmentSettings,
  getCronSettings,
  updateAssessmentSettings,
  updateCronSettings,
} from "@/lib/settings";
import { prisma } from "@/lib/prisma";

const RATE_LIMIT_SNAPSHOTS = [
  { field: "loginRateLimitPerMin", file: "e2e/.ratelimit-original" },
  { field: "portalPageLoadsPerMin", file: "e2e/.portal-ratelimit-original" },
  {
    field: "portalUploadsPerMin",
    file: "e2e/.portal-upload-ratelimit-original",
  },
  {
    field: "portalSubmitPerMin",
    file: "e2e/.portal-submit-ratelimit-original",
  },
  {
    field: "portalCommentPerMin",
    file: "e2e/.portal-comment-ratelimit-original",
  },
  {
    field: "portalPasswordAttemptsPerMin",
    file: "e2e/.portal-password-ratelimit-original",
  },
] as const;
const SCHEDULER_FILE = "e2e/.scheduler-original";

export default async function globalTeardown() {
  // Restore the rate limits that global-setup raised for the run.
  const current = await getAssessmentSettings();
  let restoredRateLimits = false;
  const restored = { ...current };
  for (const snapshot of RATE_LIMIT_SNAPSHOTS) {
    if (!existsSync(snapshot.file)) continue;
    const original = readFileSync(snapshot.file, "utf8").trim();
    unlinkSync(snapshot.file);
    const originalLimit = Number(original);
    if (Number.isInteger(originalLimit) && originalLimit > 0) {
      restored[snapshot.field] = originalLimit;
      restoredRateLimits = true;
    }
  }
  if (restoredRateLimits) {
    await updateAssessmentSettings(restored);
  }

  if (existsSync(SCHEDULER_FILE)) {
    const originalValue = readFileSync(SCHEDULER_FILE, "utf8").trim();
    unlinkSync(SCHEDULER_FILE);
    const current = await getCronSettings();
    await updateCronSettings({
      ...current,
      internalSchedulerEnabled: originalValue !== "false",
    });
  }

  await prisma.$disconnect();
}
