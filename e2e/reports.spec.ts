import { expect, test } from "@playwright/test";

import { prisma } from "@/lib/prisma";
import { createUser } from "@/lib/db/users";
import { PERMISSIONS } from "@/lib/permissions";

const ROLE_PREFIX = "E2E Reports Role";
const USER_PREFIX = "e2e-reports-";
const VENDOR_PREFIX = "E2E Reports Vendor";
const PASSWORD = "reports-password-12345";

function uniqueSuffix(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

test.afterAll(async () => {
  await prisma.user.deleteMany({
    where: { email: { startsWith: USER_PREFIX } },
  });
  await prisma.role.deleteMany({
    where: { name: { startsWith: ROLE_PREFIX } },
  });
  await prisma.vendor.deleteMany({
    where: { name: { startsWith: VENDOR_PREFIX } },
  });
  await prisma.$disconnect();
});

test("admin can download every report and sees each report action", async ({
  page,
}) => {
  const suffix = uniqueSuffix();
  const adminRole = await prisma.role.findFirstOrThrow({
    where: { name: "Admin" },
  });
  const adminEmail = `${USER_PREFIX}admin-${suffix}@example.test`;
  await createUser({
    name: "E2E Reports Admin",
    email: adminEmail,
    password: PASSWORD,
    roleId: adminRole.id,
  });
  const now = new Date();
  const vendor = await prisma.vendor.create({
    data: {
      name: `${VENDOR_PREFIX} ${suffix}`,
      contactEmail: `vendor-${suffix}@example.test`,
      tier: "HIGH",
      overallScore: 0.72,
      lastAssessedAt: now,
    },
    select: { id: true },
  });
  const assessment = await prisma.assessment.create({
    data: {
      vendorId: vendor.id,
      title: "E2E Reports Assessment",
      status: "SUBMITTED",
      submittedAt: now,
      dueDate: now,
    },
    select: { id: true },
  });
  const draftAssessment = await prisma.assessment.create({
    data: {
      vendorId: vendor.id,
      title: "E2E Reports Draft Assessment",
      status: "DRAFT",
    },
    select: { id: true },
  });
  await prisma.vendorCertification.create({
    data: {
      vendorId: vendor.id,
      name: "SOC 2 Type II",
      expiresDate: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000),
    },
  });

  try {
    await page.goto("/login");
    await page.getByLabel("Email").fill(adminEmail);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("**/dashboard");

    await page.goto(`/vendors/${vendor.id}`);
    await expect(
      page.getByRole("link", { name: "Download PDF" }),
    ).toHaveAttribute("href", `/api/vendors/${vendor.id}/report`);
    const vendorPdf = await page.request.get(
      `/api/vendors/${vendor.id}/report`,
    );
    expect(vendorPdf.status()).toBe(200);
    expect(vendorPdf.headers()["content-type"]).toContain("application/pdf");

    await page.goto(`/assessments/${assessment.id}`);
    await expect(
      page.getByRole("link", { name: "Audit evidence pack" }),
    ).toHaveAttribute(
      "href",
      `/api/assessments/${assessment.id}/evidence-pack`,
    );
    const evidencePdf = await page.request.get(
      `/api/assessments/${assessment.id}/evidence-pack`,
    );
    expect(evidencePdf.status()).toBe(200);
    expect(evidencePdf.headers()["content-type"]).toContain("application/pdf");
    const draftEvidencePdf = await page.request.get(
      `/api/assessments/${draftAssessment.id}/evidence-pack`,
    );
    expect(draftEvidencePdf.status()).toBe(404);

    await page.goto("/reports/portfolio");
    await expect(
      page.getByRole("link", { name: "Obligations PDF" }),
    ).toHaveAttribute("href", "/api/reports/obligations");
    const obligationsPdf = await page.request.get("/api/reports/obligations");
    expect(obligationsPdf.status()).toBe(200);
    expect(obligationsPdf.headers()["content-type"]).toContain(
      "application/pdf",
    );

    await page.goto("/assessments");
    await expect(
      page.getByRole("link", { name: "Operations PDF" }),
    ).toHaveAttribute("href", "/api/reports/assessment-operations");
    const operationsPdf = await page.request.get(
      "/api/reports/assessment-operations",
    );
    expect(operationsPdf.status()).toBe(200);
    expect(operationsPdf.headers()["content-type"]).toContain(
      "application/pdf",
    );

    await page.goto("/frameworks");
    await expect(
      page.getByRole("link", { name: "Compliance PDF" }),
    ).toHaveAttribute("href", "/api/reports/frameworks");
    const frameworksPdf = await page.request.get("/api/reports/frameworks");
    expect(frameworksPdf.status()).toBe(200);
    expect(frameworksPdf.headers()["content-type"]).toContain(
      "application/pdf",
    );

    await page.goto("/risk-register?status=OPEN");
    await expect(
      page.getByRole("link", { name: "Download PDF" }),
    ).toHaveAttribute("href", "/api/reports/risk-register?status=OPEN");
    const findingsPdf = await page.request.get(
      "/api/reports/risk-register?status=OPEN",
    );
    expect(findingsPdf.status()).toBe(200);
    expect(findingsPdf.headers()["content-type"]).toContain("application/pdf");
    const filteredFindingsPdf = await page.request.get(
      `/api/reports/risk-register?severity=CRITICAL&vendorId=${vendor.id}`,
    );
    expect(filteredFindingsPdf.status()).toBe(200);
    expect(filteredFindingsPdf.headers()["content-type"]).toContain(
      "application/pdf",
    );
    const invalidFilterResponse = await page.request.get(
      "/api/reports/risk-register?status=BOGUS",
    );
    expect(invalidFilterResponse.status()).toBe(400);

    await page.goto("/admin/scheduling");
    await expect(
      page.getByLabel("Email scheduled portfolio board pack"),
    ).toBeVisible();
    await expect(page.getByLabel("Recipients")).toBeVisible();
  } finally {
    await prisma.vendor.deleteMany({ where: { id: vendor.id } });
    await prisma.user.deleteMany({ where: { email: adminEmail } });
  }
});

test("reports enforce RBAC and hide gated report actions", async ({
  browser,
}) => {
  const suffix = uniqueSuffix();
  const role = await prisma.role.create({
    data: {
      name: `${ROLE_PREFIX} ${suffix}`,
      description: "vendors and frameworks viewer without assessments",
      permissions: [
        PERMISSIONS.VENDORS_VIEW,
        PERMISSIONS.FRAMEWORKS_VIEW,
        PERMISSIONS.PROFILE_VIEW,
      ],
    },
  });
  const email = `${USER_PREFIX}${suffix}@example.test`;
  await createUser({
    name: "E2E Reports Viewer",
    email,
    password: PASSWORD,
    roleId: role.id,
  });
  const vendor = await prisma.vendor.create({
    data: {
      name: `${VENDOR_PREFIX} RBAC ${suffix}`,
      contactEmail: `rbac-${suffix}@example.test`,
    },
    select: { id: true },
  });
  const assessment = await prisma.assessment.create({
    data: {
      vendorId: vendor.id,
      title: "E2E Reports RBAC Assessment",
      status: "SUBMITTED",
      submittedAt: new Date(),
    },
    select: { id: true },
  });

  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await page.goto("/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("**/dashboard");

    await page.goto("/reports/portfolio");
    await expect(
      page.getByRole("link", { name: "Obligations PDF" }),
    ).toBeVisible();
    const obligationsPdf = await page.request.get("/api/reports/obligations");
    expect(obligationsPdf.status()).toBe(200);
    const portfolioPdf = await page.request.get("/api/dashboard/report");
    expect(portfolioPdf.status()).toBe(200);

    const vendorPdf = await page.request.get(
      `/api/vendors/${vendor.id}/report`,
    );
    expect(vendorPdf.status()).toBe(200);

    await page.goto("/frameworks");
    await expect(
      page.getByRole("link", { name: "Compliance PDF" }),
    ).toHaveCount(0);
    await page.goto("/frameworks/gaps");
    await expect(
      page.getByRole("link", { name: "Compliance PDF" }),
    ).toHaveCount(0);

    const forbiddenUrls = [
      `/api/assessments/${assessment.id}/evidence-pack`,
      "/api/reports/frameworks",
      "/api/reports/risk-register",
      "/api/reports/assessment-operations",
    ];
    for (const url of forbiddenUrls) {
      const response = await page.request.get(url);
      expect(response.status(), url).toBe(403);
    }
  } finally {
    await context.close();
    await prisma.vendor.deleteMany({ where: { id: vendor.id } });
    await prisma.user.deleteMany({ where: { email } });
    await prisma.role.deleteMany({ where: { id: role.id } });
  }
});

test("assessment-only roles cannot download vendor or framework reports", async ({
  browser,
}) => {
  const suffix = uniqueSuffix();
  const role = await prisma.role.create({
    data: {
      name: `${ROLE_PREFIX} Assessments ${suffix}`,
      description: "assessments viewer without vendors or frameworks",
      permissions: [PERMISSIONS.ASSESSMENTS_VIEW, PERMISSIONS.PROFILE_VIEW],
    },
  });
  const email = `${USER_PREFIX}assess-${suffix}@example.test`;
  await createUser({
    name: "E2E Reports Assessments Viewer",
    email,
    password: PASSWORD,
    roleId: role.id,
  });
  const vendor = await prisma.vendor.create({
    data: {
      name: `${VENDOR_PREFIX} Assessments ${suffix}`,
      contactEmail: `assess-${suffix}@example.test`,
    },
    select: { id: true },
  });
  const assessment = await prisma.assessment.create({
    data: {
      vendorId: vendor.id,
      title: "E2E Reports Assessments RBAC",
      status: "SUBMITTED",
      submittedAt: new Date(),
    },
    select: { id: true },
  });

  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await page.goto("/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL((url) => !url.pathname.startsWith("/login"));

    for (const url of [
      "/api/reports/obligations",
      `/api/vendors/${vendor.id}/report`,
      "/api/reports/frameworks",
      "/api/reports/risk-register",
    ]) {
      const response = await page.request.get(url);
      if (url === "/api/reports/risk-register") {
        expect(response.status(), url).toBe(200);
      } else {
        expect(response.status(), url).toBe(403);
      }
    }
    const operationsPdf = await page.request.get(
      "/api/reports/assessment-operations",
    );
    expect(operationsPdf.status()).toBe(200);
    const evidencePdf = await page.request.get(
      `/api/assessments/${assessment.id}/evidence-pack`,
    );
    expect(evidencePdf.status()).toBe(200);
  } finally {
    await context.close();
    await prisma.vendor.deleteMany({ where: { id: vendor.id } });
    await prisma.user.deleteMany({ where: { email } });
    await prisma.role.deleteMany({ where: { id: role.id } });
  }
});
