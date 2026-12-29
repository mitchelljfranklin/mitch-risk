import { spawnSync } from "node:child_process";

import { afterAll, describe, expect, it } from "vitest";

import { getRoleByName } from "@/lib/db/roles";
import { PERMISSIONS, SYSTEM_ROLE_NAMES } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { starterTemplateDefinitions } from "../prisma/seed-data/starter-templates";

function runSeed(): void {
  const result = spawnSync(process.execPath, ["prisma/seed-runner.cjs"], {
    cwd: process.cwd(),
    env: process.env,
    encoding: "utf8",
    timeout: 110_000,
  });
  if (result.status !== 0) {
    throw new Error(
      `Seed failed (status ${result.status}):\n${result.stdout}\n${result.stderr}`,
    );
  }
}

afterAll(async () => {
  await prisma.$disconnect();
});

describe("seed remediation (integration)", () => {
  it("repairs starter questions, preserves role trims, and preserves full-template edits", async () => {
    const reviewer = await getRoleByName(SYSTEM_ROLE_NAMES.REVIEWER);
    if (!reviewer) throw new Error("Reviewer role not found");
    const originalReviewerPermissions = reviewer.permissions;

    const editedQuestion = await prisma.question.findFirstOrThrow({
      where: {
        section: {
          templateId: "full-iso-27001",
          order: 0,
        },
        order: 0,
      },
      select: { id: true, text: true },
    });
    const fullQuestionCountBefore = await prisma.question.count({
      where: { section: { templateId: "full-iso-27001" } },
    });
    const adminEditText = `${editedQuestion.text} [admin edit preserved]`;

    try {
      await prisma.role.update({
        where: { id: reviewer.id },
        data: {
          permissions: reviewer.permissions.filter(
            (permission) => permission !== PERMISSIONS.PROFILE_VIEW,
          ),
        },
      });
      await prisma.question.deleteMany({
        where: { section: { templateId: "starter-nist-csf" } },
      });
      await prisma.question.update({
        where: { id: editedQuestion.id },
        data: { text: adminEditText },
      });

      runSeed();

      const nistStarter = starterTemplateDefinitions.find(
        (definition) => definition.id === "starter-nist-csf",
      );
      if (!nistStarter) throw new Error("NIST starter definition missing");
      const nistFramework = await prisma.framework.findFirstOrThrow({
        where: { name: "NIST CSF" },
        select: { id: true },
      });
      const nistControls = await prisma.control.findMany({
        where: { frameworkId: nistFramework.id },
        orderBy: { order: "asc" },
        select: { id: true, code: true },
      });
      const expectedControlCodes = nistStarter.questions
        .map((question) => nistControls[question.controlIndex]?.code)
        .filter((code): code is string => Boolean(code))
        .sort();

      const starterQuestions = await prisma.question.findMany({
        where: { section: { templateId: "starter-nist-csf" } },
        select: {
          text: true,
          controls: { select: { control: { select: { code: true } } } },
        },
      });
      expect(starterQuestions).toHaveLength(20);
      expect(
        starterQuestions
          .map((question) => question.controls[0]?.control.code)
          .sort(),
      ).toEqual(expectedControlCodes);

      const updatedReviewer = await getRoleByName(SYSTEM_ROLE_NAMES.REVIEWER);
      expect(updatedReviewer?.permissions).not.toContain(
        PERMISSIONS.PROFILE_VIEW,
      );

      const preservedQuestion = await prisma.question.findUnique({
        where: { id: editedQuestion.id },
        select: { text: true },
      });
      expect(preservedQuestion?.text).toBe(adminEditText);
      expect(
        await prisma.question.count({
          where: { section: { templateId: "full-iso-27001" } },
        }),
      ).toBe(fullQuestionCountBefore);
    } finally {
      await prisma.role.update({
        where: { id: reviewer.id },
        data: { permissions: originalReviewerPermissions },
      });
      await prisma.question.update({
        where: { id: editedQuestion.id },
        data: { text: editedQuestion.text },
      });
    }
  }, 120_000);
});
