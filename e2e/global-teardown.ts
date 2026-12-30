import "dotenv/config";

import { existsSync, readFileSync, unlinkSync } from "node:fs";

import {
  getAssessmentSettings,
  getCronSettings,
  updateAssessmentSettings,
  updateCronSettings,
} from "@/lib/settings";
import { prisma } from "@/lib/prisma";

const RATE_LIMIT_FILE = "e2e/.ratelimit-original";
const PORTAL_RATE_LIMIT_FILE = "e2e/.portal-ratelimit-original";
const SCHEDULER_FILE = "e2e/.scheduler-original";

export default async function globalTeardown() {
  // Restore the login throttle that global-setup raised for the run.
  if (existsSync(RATE_LIMIT_FILE)) {
    const original = readFileSync(RATE_LIMIT_FILE, "utf8").trim();
    const originalLimit = Number(original);
    unlinkSync(RATE_LIMIT_FILE);
    if (Number.isFinite(originalLimit) && originalLimit > 0) {
      const current = await getAssessmentSettings();
      await updateAssessmentSettings({
        ...current,
        loginRateLimitPerMin: originalLimit,
      });
    }
  }

  if (existsSync(PORTAL_RATE_LIMIT_FILE)) {
    const original = readFileSync(PORTAL_RATE_LIMIT_FILE, "utf8").trim();
    const originalLimit = Number(original);
    unlinkSync(PORTAL_RATE_LIMIT_FILE);
    if (Number.isFinite(originalLimit) && originalLimit > 0) {
      const current = await getAssessmentSettings();
      await updateAssessmentSettings({
        ...current,
        portalPageLoadsPerMin: originalLimit,
      });
    }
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
