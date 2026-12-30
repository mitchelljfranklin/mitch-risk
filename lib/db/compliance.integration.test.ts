import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  createAssessment,
  getAssessmentByToken,
  saveResponsesForInternalUse,
  sendAssessment,
  submitAssessment,
} from "@/lib/db/assessments";
import {
  getDashboardData,
  getVendorDomainRadar,
  getVendorFrameworkSummaries,
  getVendorHeatmap,
  getVendorProfile,
} from "@/lib/db/compliance";
import {
  addQuestion,
  addSection,
  createTemplate,
  publishTemplate,
} from "@/lib/db/templates";
import { createVendor } from "@/lib/db/vendors";
import {
  computeLatestCompletedScoreTrend,
  lastTwelveUtcMonthStarts,
} from "@/lib/dashboard-overview";
import { prisma } from "@/lib/prisma";
import { buildPortfolioPdfData } from "@/lib/portfolio-report";
import { type QuestionInput } from "@/lib/schemas/template";

function sumAttentionBreakdown(breakdown: {
  unreviewed: number;
  overdueAssessments: number;
  belowThreshold: number;
  reassessments: number;
  clarifications: number;
  failedEmails: number;
}): number {
  return (
    breakdown.unreviewed +
    breakdown.overdueAssessments +
    breakdown.belowThreshold +
    breakdown.reassessments +
    breakdown.clarifications +
    breakdown.failedEmails
  );
}

const VENDOR_NAME = "P18 Compliance Vendor";
const TEMPLATE_NAME = "P18 Compliance Template";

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

async function cleanup() {
  await prisma.vendor.deleteMany({ where: { name: VENDOR_NAME } });
  await prisma.template.deleteMany({ where: { name: TEMPLATE_NAME } });
}

beforeAll(cleanup);

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("compliance domain and heatmap (integration)", () => {
  it("returns domain breakdown with correct ratios", async () => {
    const controls = await prisma.control.findMany({
      where: { framework: { name: "ISO 27001" } },
      take: 2,
    });
    if (controls.length < 2) throw new Error("not enough controls seeded");

    const template = await createTemplate({
      name: TEMPLATE_NAME,
      description: "",
    });
    const section = await addSection(template.id, "Section");
    await addQuestion(
      section.id,
      buildQuestion({
        text: "Q1?",
        type: "YES_NO",
        expectedAnswer: "YES",
        controlIds: [controls[0].id],
      }),
    );
    await addQuestion(
      section.id,
      buildQuestion({
        text: "Q2?",
        type: "YES_NO",
        expectedAnswer: "YES",
        controlIds: [controls[1].id],
      }),
    );
    await publishTemplate(template.id);

    const vendor = await createVendor({
      name: VENDOR_NAME,
      contactName: "",
      contactEmail: "compliance@example.test",
      tier: "",
      website: "",
      notes: "",
    });
    const assessment = await createAssessment(vendor.id, {
      title: "Compliance test",
      templateId: template.id,
      dueDate: "",
      reviewerId: "",
    });
    const { accessToken: token } = await sendAssessment(assessment.id);

    const portal = await getAssessmentByToken(token);
    if (!portal) throw new Error("portal not found");

    // Q1 = compliant (YES), Q2 = non-compliant (NO)
    const q1 = portal.questions.find((question) => question.text === "Q1?");
    const q2 = portal.questions.find((question) => question.text === "Q2?");
    if (!q1 || !q2) throw new Error("questions not found");

    await saveResponsesForInternalUse(token, [
      { assessmentQuestionId: q1.id, value: "YES", isNotApplicable: false },
      { assessmentQuestionId: q2.id, value: "NO", isNotApplicable: false },
    ]);
    await submitAssessment(token);

    const profile = await getVendorProfile(vendor.id);
    expect(profile).not.toBeNull();
    if (!profile) throw new Error("profile null");

    expect(profile.domainBreakdown.length).toBeGreaterThanOrEqual(1);
    expect(profile.history.length).toBeGreaterThanOrEqual(1);

    expect(profile.frameworkCompliance.length).toBeGreaterThanOrEqual(1);
    const isoCompliance = profile.frameworkCompliance.find(
      (framework) => framework.frameworkName === "ISO 27001",
    );
    expect(isoCompliance).toBeDefined();
    if (!isoCompliance) throw new Error("ISO framework compliance missing");
    expect(isoCompliance.mappedControlCount).toBeGreaterThanOrEqual(2);
    expect(isoCompliance.domains.length).toBeGreaterThanOrEqual(1);

    for (const entry of profile.domainBreakdown) {
      expect(entry.frameworkId).toBeTruthy();
      expect(entry.frameworkName).toBeTruthy();
    }

    // Exact lockout: both seeded ISO controls share one domain, Q1 answers
    // YES (compliant) and Q2 NO (not), both weighted MEDIUM -> one entry at
    // exactly half compliance with both controls counted.
    expect(profile.domainBreakdown.length).toBe(1);
    const domainEntry = profile.domainBreakdown[0]!;
    expect(domainEntry.frameworkName).toBe("ISO 27001");
    expect(domainEntry.controlCount).toBe(2);
    expect(domainEntry.complianceRatio).toBeCloseTo(0.5, 4);

    const dashboard = await getDashboardData();
    const dashboardVendor = dashboard.vendors.find(
      (entry) => entry.id === vendor.id,
    );
    expect(dashboardVendor?.lastAssessedAt).toBeInstanceOf(Date);
    const deficientControl = dashboard.topDeficientControls.find(
      (entry) => entry.code === controls[1]!.code,
    );
    expect(deficientControl?.frameworkName).toBe("ISO 27001");
    expect(deficientControl?.frameworkVersion).toBeTruthy();
    expect(deficientControl?.domain).toBe(controls[1]!.domain);
  });

  it("omits deleted controls from top deficient controls", async () => {
    const suffix = Date.now();
    const framework = await prisma.framework.create({
      data: { name: `P18 Deleted Control Framework ${suffix}`, version: "1" },
    });
    const deletedControl = await prisma.control.create({
      data: {
        frameworkId: framework.id,
        domain: "General",
        code: `DELETED-${suffix}`,
        title: "Deleted control",
        guidance: "",
        order: 0,
      },
    });
    const existingControl = await prisma.control.create({
      data: {
        frameworkId: framework.id,
        domain: "General",
        code: `EXISTING-${suffix}`,
        title: "Existing control",
        guidance: "",
        order: 1,
      },
    });
    const templateName = `${TEMPLATE_NAME} Deleted Control ${suffix}`;
    const vendorName = `${VENDOR_NAME} Deleted Control ${suffix}`;
    const template = await createTemplate({
      name: templateName,
      description: "",
    });
    const section = await addSection(template.id, "Section");
    await addQuestion(
      section.id,
      buildQuestion({
        text: "Deleted control question?",
        type: "YES_NO",
        expectedAnswer: "YES",
        controlIds: [deletedControl.id],
      }),
    );
    await addQuestion(
      section.id,
      buildQuestion({
        text: "Existing control question?",
        type: "YES_NO",
        expectedAnswer: "YES",
        controlIds: [existingControl.id],
      }),
    );
    await publishTemplate(template.id);
    const vendor = await createVendor({
      name: vendorName,
      contactName: "",
      contactEmail: "deleted-control@example.test",
      tier: "",
      website: "",
      notes: "",
    });
    try {
      const assessment = await createAssessment(vendor.id, {
        title: "Deleted control test",
        templateId: template.id,
        dueDate: "",
        reviewerId: "",
      });
      const { accessToken: token } = await sendAssessment(assessment.id);
      const portal = await getAssessmentByToken(token);
      if (!portal) throw new Error("portal not found");
      await saveResponsesForInternalUse(
        token,
        portal.questions.map((question) => ({
          assessmentQuestionId: question.id,
          value: "NO",
          isNotApplicable: false,
        })),
      );
      await submitAssessment(token);

      await prisma.control.delete({ where: { id: deletedControl.id } });

      const dashboard = await getDashboardData();
      expect(
        dashboard.topDeficientControls.some(
          (entry) =>
            entry.code === "?" ||
            entry.title === "Unknown" ||
            entry.code === deletedControl.code,
        ),
      ).toBe(false);
      expect(
        dashboard.topDeficientControls.find(
          (entry) => entry.code === existingControl.code,
        ),
      ).toMatchObject({
        title: "Existing control",
        frameworkName: framework.name,
        frameworkVersion: "1",
        domain: "General",
        vendorCount: 1,
      });
    } finally {
      await prisma.vendor.deleteMany({ where: { id: vendor.id } });
      await prisma.template.deleteMany({ where: { id: template.id } });
      await prisma.framework.deleteMany({ where: { id: framework.id } });
    }
  });

  it("heatmap returns rag=none for controls with no mapped questions", async () => {
    const framework = await prisma.framework.findFirst({
      where: { name: "ISO 27001" },
    });
    if (!framework) throw new Error("no framework seeded");

    const control = await prisma.control.findFirst({
      where: { frameworkId: framework.id },
    });
    if (!control) throw new Error("no controls seeded");

    const template = await createTemplate({
      name: TEMPLATE_NAME + " 2",
      description: "",
    });
    const section = await addSection(template.id, "Section");
    await addQuestion(
      section.id,
      buildQuestion({
        text: "Q1?",
        type: "YES_NO",
        expectedAnswer: "YES",
        controlIds: [control.id],
      }),
    );
    await publishTemplate(template.id);

    const vendor = await createVendor({
      name: VENDOR_NAME + " 2",
      contactName: "",
      contactEmail: "heatmap@example.test",
      tier: "",
      website: "",
      notes: "",
    });
    const assessment = await createAssessment(vendor.id, {
      title: "Heatmap none test",
      templateId: template.id,
      dueDate: "",
      reviewerId: "",
    });
    const { accessToken: token } = await sendAssessment(assessment.id);

    const portal = await getAssessmentByToken(token);
    if (!portal) throw new Error("portal not found");

    await saveResponsesForInternalUse(token, [
      {
        assessmentQuestionId: portal.questions[0].id,
        value: "YES",
        isNotApplicable: false,
      },
    ]);
    await submitAssessment(token);

    const heatmap = await getVendorHeatmap(vendor.id, framework.id);
    expect(heatmap.length).toBeGreaterThan(0);

    const unmappedControls = heatmap.filter(
      (control) => control.rag === "none",
    );
    expect(unmappedControls.length).toBeGreaterThan(0);
    for (const control of unmappedControls) {
      expect(control.complianceRatio).toBe(0);
    }

    await prisma.vendor.deleteMany({ where: { name: VENDOR_NAME + " 2" } });
    await prisma.template.deleteMany({
      where: { name: TEMPLATE_NAME + " 2" },
    });
  });

  it("returns shared-responsibility flags from the framework library", async () => {
    const sharedControl = await prisma.control.findFirst({
      where: { isSharedResponsibility: true },
      select: { id: true, frameworkId: true },
    });
    if (!sharedControl) throw new Error("no shared control seeded");
    const template = await createTemplate({
      name: TEMPLATE_NAME + " Shared",
      description: "",
    });
    const section = await addSection(template.id, "Section");
    await addQuestion(
      section.id,
      buildQuestion({
        text: "Shared control question?",
        type: "YES_NO",
        expectedAnswer: "YES",
        controlIds: [sharedControl.id],
      }),
    );
    await publishTemplate(template.id);
    const vendor = await createVendor({
      name: VENDOR_NAME + " Shared",
      contactName: "",
      contactEmail: "shared@example.test",
      tier: "",
      website: "",
      notes: "",
    });
    const assessment = await createAssessment(vendor.id, {
      title: "Shared responsibility heatmap test",
      templateId: template.id,
      dueDate: "",
      reviewerId: "",
    });
    const { accessToken: token } = await sendAssessment(assessment.id);
    const portal = await getAssessmentByToken(token);
    if (!portal) throw new Error("portal not found");
    await saveResponsesForInternalUse(token, [
      {
        assessmentQuestionId: portal.questions[0].id,
        value: "YES",
        isNotApplicable: false,
      },
    ]);
    await submitAssessment(token);
    const heatmap = await getVendorHeatmap(
      vendor.id,
      sharedControl.frameworkId,
    );
    const entry = heatmap.find((control) => control.id === sharedControl.id);
    expect(entry).toBeDefined();
    expect(entry?.isSharedResponsibility).toBe(true);
    expect(heatmap.some((control) => !control.isSharedResponsibility)).toBe(
      true,
    );
    await prisma.vendor.deleteMany({
      where: { name: VENDOR_NAME + " Shared" },
    });
    await prisma.template.deleteMany({
      where: { name: TEMPLATE_NAME + " Shared" },
    });
  });

  it("heatmap returns RAG based on thresholds", async () => {
    const controls = await prisma.control.findMany({
      where: { framework: { name: "ISO 27001" } },
      take: 1,
    });
    if (controls.length < 1) throw new Error("no controls seeded");

    const template = await createTemplate({
      name: TEMPLATE_NAME + " 3",
      description: "",
    });
    const section = await addSection(template.id, "Section");
    await addQuestion(
      section.id,
      buildQuestion({
        text: "Q1?",
        type: "YES_NO",
        expectedAnswer: "YES",
        controlIds: [controls[0].id],
      }),
    );
    await publishTemplate(template.id);

    const vendor = await createVendor({
      name: VENDOR_NAME + " 3",
      contactName: "",
      contactEmail: "rag@example.test",
      tier: "",
      website: "",
      notes: "",
    });
    const assessment = await createAssessment(vendor.id, {
      title: "RAG test",
      templateId: template.id,
      dueDate: "",
      reviewerId: "",
    });
    const { accessToken: token } = await sendAssessment(assessment.id);

    const portal = await getAssessmentByToken(token);
    if (!portal) throw new Error("portal not found");

    // Non-compliant → should trigger red (< 60% amber)
    await saveResponsesForInternalUse(token, [
      {
        assessmentQuestionId: portal.questions[0].id,
        value: "NO",
        isNotApplicable: false,
      },
    ]);
    await submitAssessment(token);

    const framework = await prisma.framework.findFirst({
      where: { name: "ISO 27001" },
    });
    if (!framework) throw new Error("no framework");
    const heatmap = await getVendorHeatmap(vendor.id, framework.id);

    const mappedControl = heatmap.find(
      (control) => control.id === controls[0].id,
    );
    expect(mappedControl).toBeDefined();
    if (!mappedControl) throw new Error("control not in heatmap");
    expect(mappedControl.rag).toBe("red");
    expect(mappedControl.complianceRatio).toBe(0);

    await prisma.vendor.deleteMany({ where: { name: VENDOR_NAME + " 3" } });
    await prisma.template.deleteMany({
      where: { name: TEMPLATE_NAME + " 3" },
    });
  });
});

describe("domain compliance radar (integration)", () => {
  async function submitMappedAssessment(
    vendorId: string,
    templateId: string,
    answer: string,
    title = "Radar test",
  ) {
    const assessment = await createAssessment(vendorId, {
      title,
      templateId,
      dueDate: "",
      reviewerId: "",
    });
    const { accessToken: token } = await sendAssessment(assessment.id);

    const portal = await getAssessmentByToken(token);
    if (!portal) throw new Error("portal not found");

    const question = portal.questions[0];
    if (!question) throw new Error("no questions");

    await saveResponsesForInternalUse(token, [
      {
        assessmentQuestionId: question.id,
        value: answer,
        isNotApplicable: false,
      },
    ]);
    await submitAssessment(token);
  }

  it("returns a single series when only one assessment exists", async () => {
    const control = await prisma.control.findFirst({
      where: { framework: { name: "ISO 27001" } },
    });
    if (!control) throw new Error("no control seeded");

    const template = await createTemplate({
      name: TEMPLATE_NAME + " Radar 1",
      description: "",
    });
    const section = await addSection(template.id, "Section");
    await addQuestion(
      section.id,
      buildQuestion({
        text: "Q1?",
        type: "YES_NO",
        expectedAnswer: "YES",
        controlIds: [control.id],
      }),
    );
    await publishTemplate(template.id);

    const vendor = await createVendor({
      name: VENDOR_NAME + " Radar 1",
      contactName: "",
      contactEmail: "radar1@example.test",
      tier: "",
      website: "",
      notes: "",
    });

    await submitMappedAssessment(vendor.id, template.id, "YES");

    const radar = await getVendorDomainRadar(vendor.id, control.frameworkId);

    const domainControlCount = await prisma.control.count({
      where: { frameworkId: control.frameworkId, domain: control.domain },
    });

    expect(radar.hasPrevious).toBe(false);
    expect(radar.domains.length).toBeGreaterThan(0);
    for (const domain of radar.domains) {
      expect(domain.previous).toBeNull();
      expect(domain.current).toBe(100);
      expect(domain.currentRatio).toBe(1);
      expect(domain.controlCount).toBe(domainControlCount);
    }

    const summaries = await getVendorFrameworkSummaries(vendor.id, [
      {
        id: control.frameworkId,
        name: "ISO 27001",
        version: "2022",
      },
    ]);
    expect(summaries).toHaveLength(1);
    expect(summaries[0]?.ratio).toBeCloseTo(1, 4);
    expect(summaries[0]?.assessedControlCount).toBeGreaterThanOrEqual(1);
    expect(summaries[0]?.totalControlCount).toBeGreaterThanOrEqual(
      summaries[0]?.assessedControlCount ?? 0,
    );
    expect(summaries[0]?.domains[0]?.controlCount).toBe(domainControlCount);
    expect(summaries[0]?.gapCount).toBe(0);
    expect(summaries[0]?.assessment?.title).toBe("Radar test");

    await prisma.vendor.deleteMany({
      where: { name: VENDOR_NAME + " Radar 1" },
    });
    await prisma.template.deleteMany({
      where: { name: TEMPLATE_NAME + " Radar 1" },
    });
  });

  it("uses the latest scored assessment per framework for summaries", async () => {
    const isoControl = await prisma.control.findFirst({
      where: { framework: { name: "ISO 27001" } },
    });
    const socControl = await prisma.control.findFirst({
      where: { framework: { name: "SOC 2" } },
    });
    if (!isoControl || !socControl) {
      throw new Error("seeded framework controls missing");
    }

    const isoFramework = await prisma.framework.findUniqueOrThrow({
      where: { id: isoControl.frameworkId },
    });
    const socFramework = await prisma.framework.findUniqueOrThrow({
      where: { id: socControl.frameworkId },
    });

    const isoTemplate = await createTemplate({
      name: TEMPLATE_NAME + " Per Framework ISO",
      description: "",
    });
    const isoSection = await addSection(isoTemplate.id, "Section");
    await addQuestion(
      isoSection.id,
      buildQuestion({
        text: "ISO control compliant?",
        type: "YES_NO",
        expectedAnswer: "YES",
        controlIds: [isoControl.id],
      }),
    );
    await publishTemplate(isoTemplate.id);

    const socTemplate = await createTemplate({
      name: TEMPLATE_NAME + " Per Framework SOC",
      description: "",
    });
    const socSection = await addSection(socTemplate.id, "Section");
    await addQuestion(
      socSection.id,
      buildQuestion({
        text: "SOC control compliant?",
        type: "YES_NO",
        expectedAnswer: "YES",
        controlIds: [socControl.id],
      }),
    );
    await publishTemplate(socTemplate.id);

    const vendor = await createVendor({
      name: VENDOR_NAME + " Per Framework",
      contactName: "",
      contactEmail: "per-framework@example.test",
      tier: "",
      website: "",
      notes: "",
    });

    await submitMappedAssessment(
      vendor.id,
      isoTemplate.id,
      "YES",
      "Older ISO assessment",
    );
    await new Promise((resolve) => setTimeout(resolve, 5));
    await submitMappedAssessment(
      vendor.id,
      socTemplate.id,
      "NO",
      "Newer SOC assessment",
    );

    const summaries = await getVendorFrameworkSummaries(vendor.id, [
      {
        id: isoFramework.id,
        name: isoFramework.name,
        version: isoFramework.version,
      },
      {
        id: socFramework.id,
        name: socFramework.name,
        version: socFramework.version,
      },
    ]);

    const isoSummary = summaries.find(
      (summary) => summary.frameworkId === isoFramework.id,
    );
    const socSummary = summaries.find(
      (summary) => summary.frameworkId === socFramework.id,
    );
    expect(isoSummary?.ratio).toBeCloseTo(1, 4);
    expect(isoSummary?.assessment?.title).toBe("Older ISO assessment");
    expect(isoSummary?.domains.length).toBeGreaterThan(0);
    expect(socSummary?.ratio).toBeCloseTo(0, 4);
    expect(socSummary?.gapCount).toBeGreaterThanOrEqual(1);
    expect(socSummary?.assessment?.title).toBe("Newer SOC assessment");

    await prisma.vendor.deleteMany({
      where: { name: VENDOR_NAME + " Per Framework" },
    });
    await prisma.template.deleteMany({
      where: {
        name: {
          in: [
            TEMPLATE_NAME + " Per Framework ISO",
            TEMPLATE_NAME + " Per Framework SOC",
          ],
        },
      },
    });
  });

  it("returns current vs previous when two assessments exist", async () => {
    const control = await prisma.control.findFirst({
      where: { framework: { name: "ISO 27001" } },
    });
    if (!control) throw new Error("no control seeded");

    const template = await createTemplate({
      name: TEMPLATE_NAME + " Radar 2",
      description: "",
    });
    const section = await addSection(template.id, "Section");
    await addQuestion(
      section.id,
      buildQuestion({
        text: "Q1?",
        type: "YES_NO",
        expectedAnswer: "YES",
        controlIds: [control.id],
      }),
    );
    await publishTemplate(template.id);

    const vendor = await createVendor({
      name: VENDOR_NAME + " Radar 2",
      contactName: "",
      contactEmail: "radar2@example.test",
      tier: "",
      website: "",
      notes: "",
    });

    await submitMappedAssessment(vendor.id, template.id, "NO");
    await submitMappedAssessment(vendor.id, template.id, "YES");

    const radar = await getVendorDomainRadar(vendor.id, control.frameworkId);

    expect(radar.hasPrevious).toBe(true);
    expect(radar.domains.length).toBeGreaterThan(0);
    for (const domain of radar.domains) {
      expect(domain.current).toBe(100);
      expect(domain.currentRatio).toBe(1);
      expect(domain.previous).toBe(0);
    }

    await prisma.vendor.deleteMany({
      where: { name: VENDOR_NAME + " Radar 2" },
    });
    await prisma.template.deleteMany({
      where: { name: TEMPLATE_NAME + " Radar 2" },
    });
  });

  it("returns empty domains when no questions map to the framework", async () => {
    const framework = await prisma.framework.findFirst({
      where: { name: "Essential Eight" },
    });
    if (!framework) throw new Error("no framework seeded");

    const control = await prisma.control.findFirst({
      where: { framework: { name: "ISO 27001" } },
    });
    if (!control) throw new Error("no control seeded");

    const template = await createTemplate({
      name: TEMPLATE_NAME + " Radar 3",
      description: "",
    });
    const section = await addSection(template.id, "Section");
    await addQuestion(
      section.id,
      buildQuestion({
        text: "Q1?",
        type: "YES_NO",
        expectedAnswer: "YES",
        controlIds: [control.id],
      }),
    );
    await publishTemplate(template.id);

    const vendor = await createVendor({
      name: VENDOR_NAME + " Radar 3",
      contactName: "",
      contactEmail: "radar3@example.test",
      tier: "",
      website: "",
      notes: "",
    });

    await submitMappedAssessment(vendor.id, template.id, "YES");

    const radar = await getVendorDomainRadar(vendor.id, framework.id);

    expect(radar.domains).toEqual([]);
    expect(radar.hasPrevious).toBe(false);

    await prisma.vendor.deleteMany({
      where: { name: VENDOR_NAME + " Radar 3" },
    });
    await prisma.template.deleteMany({
      where: { name: TEMPLATE_NAME + " Radar 3" },
    });
  });
});

describe("dashboard attention summary (integration)", () => {
  it("gates failed email attention by settings permission", async () => {
    const log = await prisma.notificationLog.create({
      data: {
        type: "TEST",
        sentTo: "attention-test@example.test",
        subject: "Attention test",
        status: "FAILED",
        sentAt: new Date(),
      },
      select: { id: true },
    });
    const staleRetryLog = await prisma.notificationLog.create({
      data: {
        type: "TEST",
        sentTo: "attention-stale-retry@example.test",
        subject: "Stale retrying email",
        status: "RETRYING",
        sentAt: new Date(Date.now() - 10 * 60 * 1000),
      },
      select: { id: true },
    });
    const freshRetryLog = await prisma.notificationLog.create({
      data: {
        type: "TEST",
        sentTo: "attention-fresh-retry@example.test",
        subject: "Fresh retrying email",
        status: "RETRYING",
        sentAt: new Date(),
      },
      select: { id: true },
    });
    try {
      const withFailed = await getDashboardData({ includeFailedEmails: true });
      const withoutFailed = await getDashboardData({
        includeFailedEmails: false,
      });
      expect(withFailed.attentionBreakdown.failedEmails).toBeGreaterThanOrEqual(
        1,
      );
      expect(withoutFailed.attentionBreakdown.failedEmails).toBe(0);
      expect(withFailed.needsAttention).toBeGreaterThan(
        withoutFailed.needsAttention,
      );
      expect(sumAttentionBreakdown(withFailed.attentionBreakdown)).toBe(
        withFailed.needsAttention,
      );
      expect(withFailed.attentionBreakdown.unreviewed).toBe(
        withFailed.attentionGroups.unreviewed.length,
      );
      expect(withFailed.attentionBreakdown.clarifications).toBe(
        withFailed.attentionGroups.clarifications.length,
      );
      expect(withFailed.attentionBreakdown.failedEmails).toBe(
        withFailed.attentionGroups.failedEmails.length,
      );
      expect(
        withFailed.attentionGroups.failedEmails.some(
          (email) => email.sentTo === "attention-test@example.test",
        ),
      ).toBe(true);
      expect(
        withFailed.attentionGroups.failedEmails.some(
          (email) =>
            email.sentTo === "attention-stale-retry@example.test" &&
            email.status === "RETRYING",
        ),
      ).toBe(true);
      expect(
        withFailed.attentionGroups.failedEmails.some(
          (email) => email.sentTo === "attention-fresh-retry@example.test",
        ),
      ).toBe(false);
      expect(withoutFailed.attentionGroups.failedEmails).toEqual([]);

      const pdfData = buildPortfolioPdfData(
        withFailed,
        "Attention Org",
        "2026-01-01",
        { green: 0.85, amber: 0.6 },
        {
          findings: {
            open: withFailed.openFindings,
            remediated: 0,
            riskAccepted: 0,
            openBySeverity: { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 },
          },
          coverage: {
            totalVendors: withFailed.vendorCount,
            assessedInLast12Months: 0,
            notAssessedInLast12Months: 0,
            neverAssessed: withFailed.vendorCount,
            mappedToFramework: 0,
          },
          openFindingsByVendor: {},
          obligations: [],
          reassessments: [],
        },
      );
      expect(pdfData.needsAttention).toBe(withFailed.needsAttention);
      expect(pdfData.needsAttentionBreakdown).toEqual(
        withFailed.attentionBreakdown,
      );
    } finally {
      await prisma.notificationLog.deleteMany({
        where: {
          id: { in: [log.id, staleRetryLog.id, freshRetryLog.id] },
        },
      });
    }
  });

  it("returns permission-scoped triage lists with matching membership and order", async () => {
    const vendorName = `${VENDOR_NAME} Attention Lists ${Date.now()}`;
    const vendor = await createVendor({
      name: vendorName,
      contactName: "",
      contactEmail: "attention-lists@example.test",
      tier: "",
      website: "",
      notes: "",
    });
    try {
      const olderSubmitted = await prisma.assessment.create({
        data: {
          vendorId: vendor.id,
          title: "Attention Unreviewed Older",
          status: "SUBMITTED",
          submittedAt: new Date("2026-01-01T00:00:00Z"),
          createdAt: new Date("2026-01-01T00:00:00Z"),
        },
        select: { id: true },
      });
      const newerSubmitted = await prisma.assessment.create({
        data: {
          vendorId: vendor.id,
          title: "Attention Unreviewed Newer",
          status: "SUBMITTED",
          submittedAt: new Date("2026-02-01T00:00:00Z"),
          createdAt: new Date("2026-02-01T00:00:00Z"),
        },
        select: { id: true },
      });
      const clarification = await prisma.assessment.create({
        data: {
          vendorId: vendor.id,
          title: "Attention Clarification",
          status: "IN_PROGRESS",
        },
        select: { id: true },
      });
      const question = await prisma.assessmentQuestion.create({
        data: {
          assessmentId: clarification.id,
          sectionTitle: "General",
          text: "Clarify this answer",
          type: "YES_NO",
          riskWeight: "MEDIUM",
          required: true,
          controlIds: [],
          order: 1,
        },
        select: { id: true },
      });
      await prisma.response.create({
        data: {
          assessmentId: clarification.id,
          assessmentQuestionId: question.id,
          value: "YES",
          isCompliant: true,
          review: {
            create: {
              decision: "CLARIFICATION_REQUESTED",
              note: "Please clarify.",
            },
          },
        },
      });

      const dashboard = await getDashboardData({ includeFailedEmails: false });
      const unreviewed = dashboard.attentionGroups.unreviewed.filter(
        (entry) => entry.vendorId === vendor.id,
      );
      expect(unreviewed.map((entry) => entry.id)).toEqual([
        olderSubmitted.id,
        newerSubmitted.id,
      ]);
      expect(unreviewed.map((entry) => entry.title)).toEqual([
        "Attention Unreviewed Older",
        "Attention Unreviewed Newer",
      ]);
      expect(unreviewed.every((entry) => entry.vendorName === vendorName)).toBe(
        true,
      );
      expect(
        dashboard.attentionGroups.clarifications.filter(
          (entry) => entry.vendorId === vendor.id,
        ),
      ).toEqual([
        {
          id: clarification.id,
          title: "Attention Clarification",
          vendorId: vendor.id,
          vendorName,
        },
      ]);

      const hiddenLists = await getDashboardData({
        includeAssessmentAttentionLists: false,
        includeFailedEmails: false,
      });
      expect(hiddenLists.attentionGroups.unreviewed).toEqual([]);
      expect(hiddenLists.attentionGroups.clarifications).toEqual([]);
      expect(hiddenLists.attentionBreakdown.unreviewed).toBeGreaterThanOrEqual(
        2,
      );
    } finally {
      await prisma.vendor.deleteMany({ where: { id: vendor.id } });
    }
  });
});

describe("dashboard latest assessment selection (integration)", () => {
  it("uses submission time rather than creation time for the latest assessment", async () => {
    const vendor = await createVendor({
      name: `${VENDOR_NAME} Latest`,
      contactName: "",
      contactEmail: "latest@example.test",
      tier: "",
      website: "",
      notes: "",
    });
    try {
      await prisma.assessment.create({
        data: {
          vendorId: vendor.id,
          title: "Created later, submitted earlier",
          status: "COMPLETED",
          score: 0.4,
          createdAt: new Date("2026-02-01T00:00:00Z"),
          submittedAt: new Date("2026-02-05T00:00:00Z"),
          completedAt: new Date("2026-02-05T00:00:00Z"),
        },
      });
      await prisma.assessment.create({
        data: {
          vendorId: vendor.id,
          title: "Created earlier, submitted later",
          status: "COMPLETED",
          score: 0.9,
          createdAt: new Date("2026-01-01T00:00:00Z"),
          submittedAt: new Date("2026-03-01T00:00:00Z"),
          completedAt: new Date("2026-03-01T00:00:00Z"),
        },
      });

      const dashboard = await getDashboardData();
      const row = dashboard.vendors.find((entry) => entry.id === vendor.id);
      expect(row?.latestAssessmentTitle).toBe(
        "Created earlier, submitted later",
      );
      expect(row?.latestAssessmentDate).toEqual(
        new Date("2026-03-01T00:00:00Z"),
      );
    } finally {
      await prisma.vendor.deleteMany({ where: { id: vendor.id } });
    }
  });
});

describe("dashboard trend calculations (integration)", () => {
  const TREND_VENDOR_PREFIX = "P18 Trend Vendor";
  const TREND_NOW = new Date("2050-06-15T12:00:00.000Z");

  async function cleanupTrendVendors() {
    await prisma.vendor.deleteMany({
      where: { name: { startsWith: TREND_VENDOR_PREFIX } },
    });
  }

  async function createTrendVendor(nameSuffix: string, createdAt: Date) {
    return prisma.vendor.create({
      data: {
        name: `${TREND_VENDOR_PREFIX} ${nameSuffix}`,
        contactEmail: `${nameSuffix.replaceAll(" ", ".").toLowerCase()}@example.test`,
        createdAt,
        updatedAt: createdAt,
      },
      select: { id: true },
    });
  }

  beforeAll(cleanupTrendVendors);

  afterAll(async () => {
    await cleanupTrendVendors();
  });

  it("compares vendors added in the current six months against the prior six months", async () => {
    await cleanupTrendVendors();
    await createTrendVendor("Current A", new Date("2050-01-10T00:00:00Z"));
    await createTrendVendor("Current B", new Date("2050-04-10T00:00:00Z"));
    await createTrendVendor("Prior A", new Date("2049-08-10T00:00:00Z"));

    const growing = await getDashboardData({
      now: TREND_NOW,
      includeFailedEmails: false,
      includeAssessmentAttentionLists: false,
    });
    expect(growing.vendorTrend).toBe("up");

    await cleanupTrendVendors();
    await createTrendVendor("Current C", new Date("2050-02-10T00:00:00Z"));
    await createTrendVendor("Prior B", new Date("2049-08-10T00:00:00Z"));
    await createTrendVendor("Prior C", new Date("2049-09-10T00:00:00Z"));

    const shrinking = await getDashboardData({
      now: TREND_NOW,
      includeFailedEmails: false,
      includeAssessmentAttentionLists: false,
    });
    expect(shrinking.vendorTrend).toBe("down");

    await cleanupTrendVendors();
    await createTrendVendor("Current D", new Date("2050-02-10T00:00:00Z"));
    await createTrendVendor("Prior D", new Date("2049-09-10T00:00:00Z"));

    const steady = await getDashboardData({
      now: TREND_NOW,
      includeFailedEmails: false,
      includeAssessmentAttentionLists: false,
    });
    expect(steady.vendorTrend).toBe("stable");
    await cleanupTrendVendors();
  });

  it("compares open findings now against open findings six months earlier", async () => {
    await cleanupTrendVendors();
    const vendor = await createTrendVendor(
      "Findings",
      new Date("2020-01-01T00:00:00Z"),
    );
    const assessment = await prisma.assessment.create({
      data: {
        vendorId: vendor.id,
        title: "Trend findings assessment",
        status: "COMPLETED",
        createdAt: new Date("2020-01-01T00:00:00Z"),
        updatedAt: new Date("2020-01-01T00:00:00Z"),
      },
      select: { id: true },
    });

    await prisma.finding.create({
      data: {
        assessmentId: assessment.id,
        severity: "MEDIUM",
        status: "REMEDIATED",
        title: "Resolved after cutoff",
        description: "Was open six months ago and is closed now",
        createdAt: new Date("2049-08-01T00:00:00Z"),
        resolvedAt: new Date("2050-01-01T00:00:00Z"),
      },
    });
    const improving = await getDashboardData({
      now: TREND_NOW,
      includeFailedEmails: false,
      includeAssessmentAttentionLists: false,
    });
    expect(improving.findingTrend).toBe("down");

    for (const suffix of ["A", "B"]) {
      await prisma.finding.create({
        data: {
          assessmentId: assessment.id,
          severity: "HIGH",
          status: "OPEN",
          title: `New open finding ${suffix}`,
          description: "Created within the current window",
          createdAt: new Date("2050-03-01T00:00:00Z"),
        },
      });
    }
    const worsening = await getDashboardData({
      now: TREND_NOW,
      includeFailedEmails: false,
      includeAssessmentAttentionLists: false,
    });
    expect(worsening.findingTrend).toBe("up");
    await cleanupTrendVendors();
  });

  it("uses the latest completed score per vendor over a trailing twelve-month window", async () => {
    await cleanupTrendVendors();
    for (let index = 0; index < 10; index++) {
      const vendor = await createTrendVendor(
        `Score Up ${index}`,
        new Date("2020-01-01T00:00:00Z"),
      );
      await prisma.assessment.create({
        data: {
          vendorId: vendor.id,
          title: "Older score",
          status: "COMPLETED",
          score: 0,
          createdAt: new Date("2050-03-01T00:00:00Z"),
          updatedAt: new Date("2050-03-01T00:00:00Z"),
          submittedAt: new Date("2050-03-01T00:00:00Z"),
          completedAt: new Date("2050-03-01T00:00:00Z"),
        },
      });
      await prisma.assessment.create({
        data: {
          vendorId: vendor.id,
          title: "Newer score",
          status: "COMPLETED",
          score: 1,
          createdAt: new Date("2050-06-05T00:00:00Z"),
          updatedAt: new Date("2050-06-05T00:00:00Z"),
          submittedAt: new Date("2050-06-05T00:00:00Z"),
          completedAt: new Date("2050-06-05T00:00:00Z"),
        },
      });
    }

    const dashboard = await getDashboardData({
      now: TREND_NOW,
      includeFailedEmails: false,
      includeAssessmentAttentionLists: false,
    });
    const scoredAssessments = await prisma.assessment.findMany({
      where: {
        status: { notIn: ["DRAFT", "SENT", "IN_PROGRESS"] },
        score: { not: null },
      },
      select: {
        id: true,
        vendorId: true,
        score: true,
        createdAt: true,
        submittedAt: true,
        completedAt: true,
      },
    });
    const expectedSamples = scoredAssessments
      .filter(
        (assessment) =>
          assessment.score !== null &&
          new Date(
            assessment.submittedAt ??
              assessment.completedAt ??
              assessment.createdAt,
          ).getTime() <= TREND_NOW.getTime(),
      )
      .map((assessment) => ({
        assessmentId: assessment.id,
        vendorId: assessment.vendorId,
        score: assessment.score as number,
        completedAt: new Date(
          assessment.submittedAt ??
            assessment.completedAt ??
            assessment.createdAt,
        ),
      }));
    const expectedTrend = computeLatestCompletedScoreTrend(
      expectedSamples,
      lastTwelveUtcMonthStarts(TREND_NOW),
    )
      .map((point) => point.averageScore)
      .filter((averageScore): averageScore is number => averageScore !== null);

    expect(dashboard.portfolioScoreTrend).toEqual(expectedTrend);
    expect(dashboard.portfolioScoreTrend.length).toBeLessThanOrEqual(12);
    expect(dashboard.scoreTrend).toBe("up");
    await cleanupTrendVendors();
  });
});

describe("dashboard top deficient control tie-breaker (integration)", () => {
  it("orders controls tied at the top-ten cutoff by control id", async () => {
    const suffix = Date.now();
    const framework = await prisma.framework.create({
      data: {
        name: `P79 Tie Framework ${suffix}`,
        version: "1",
      },
      select: { id: true },
    });
    const controls = [];
    for (let index = 1; index <= 11; index += 1) {
      controls.push(
        await prisma.control.create({
          data: {
            id: `p79-tie-control-${String(index).padStart(2, "0")}`,
            frameworkId: framework.id,
            domain: "General",
            code: `C-${String(index).padStart(2, "0")}`,
            title: `Tied control ${index}`,
            guidance: "",
            order: index,
          },
          select: { id: true },
        }),
      );
    }

    const existingCounts = await prisma.$queryRaw<{ max_count: number }[]>`
      SELECT COALESCE(MAX(vendor_count), 0)::int AS max_count
      FROM (
        SELECT COUNT(DISTINCT a."vendorId") AS vendor_count
        FROM responses r
        JOIN assessment_questions aq ON aq.id = r."assessmentQuestionId"
        JOIN assessments a ON a.id = r."assessmentId"
        CROSS JOIN LATERAL unnest(aq."controlIds") AS u(ctrl)
        JOIN "controls" c ON c.id = u.ctrl
        WHERE r."isCompliant" = false
          AND a."status" NOT IN ('DRAFT', 'SENT', 'IN_PROGRESS')
        GROUP BY u.ctrl
      ) counts
    `;
    const vendorCount = Number(existingCounts[0]?.max_count ?? 0) + 1;
    const vendorIds: string[] = [];
    try {
      for (let index = 0; index < vendorCount; index += 1) {
        const vendor = await prisma.vendor.create({
          data: {
            name: `P79 Tie Vendor ${suffix}-${index}`,
            contactEmail: `p79-tie-${suffix}-${index}@example.test`,
          },
          select: { id: true },
        });
        vendorIds.push(vendor.id);
        const assessment = await prisma.assessment.create({
          data: {
            vendorId: vendor.id,
            title: `P79 Tie Assessment ${suffix}-${index}`,
            status: "COMPLETED",
            questions: {
              create: controls.map((control, questionIndex) => ({
                sectionTitle: "General",
                text: `Question ${questionIndex + 1}`,
                type: "YES_NO",
                riskWeight: "MEDIUM",
                required: true,
                order: questionIndex,
                controlIds: [control.id],
              })),
            },
          },
          include: { questions: { select: { id: true } } },
        });
        await prisma.response.createMany({
          data: assessment.questions.map((question) => ({
            assessmentId: assessment.id,
            assessmentQuestionId: question.id,
            isCompliant: false,
          })),
        });
      }

      const first = await getDashboardData({
        includeFailedEmails: false,
        includeAssessmentAttentionLists: false,
      });
      const second = await getDashboardData({
        includeFailedEmails: false,
        includeAssessmentAttentionLists: false,
      });
      const expectedCodes = controls
        .slice(0, 10)
        .map((_, index) => `C-${String(index + 1).padStart(2, "0")}`);
      expect(first.topDeficientControls.map((control) => control.code)).toEqual(
        expectedCodes,
      );
      expect(
        first.topDeficientControls.map((control) => control.vendorCount),
      ).toEqual(Array.from({ length: 10 }, () => vendorCount));
      expect(second.topDeficientControls).toEqual(first.topDeficientControls);
    } finally {
      await prisma.vendor.deleteMany({ where: { id: { in: vendorIds } } });
      await prisma.framework.deleteMany({ where: { id: framework.id } });
    }
  }, 120_000);
});
