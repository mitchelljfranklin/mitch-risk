import { afterAll, describe, expect, it } from "vitest";

import { listAssessments } from "@/lib/db/assessments";
import { listAuditLogs } from "@/lib/db/audit";
import { listEmailLogs } from "@/lib/db/notifications";
import { prisma } from "@/lib/prisma";

const boundary = new Date("2026-03-10T23:30:00.000Z");

afterAll(async () => {
  await prisma.$disconnect();
});

describe("date-only filter bounds use the UTC calendar", () => {
  it("includes late-UTC events across assessments, audit, and email logs", async () => {
    const suffix = Date.now();
    const vendorName = `UTC Filter Vendor ${suffix}`;
    const auditEntity = `utc-filter-audit-${suffix}`;
    const emailSubject = `UTC filter email ${suffix}`;
    const vendor = await prisma.vendor.create({
      data: {
        name: vendorName,
        contactEmail: "utc-filter@example.test",
      },
      select: { id: true },
    });
    const assessment = await prisma.assessment.create({
      data: {
        vendorId: vendor.id,
        title: `UTC filter assessment ${suffix}`,
        createdAt: boundary,
      },
      select: { id: true },
    });
    const audit = await prisma.auditLog.create({
      data: {
        action: "UPDATE_SETTINGS",
        entityType: "Setting",
        entityId: auditEntity,
        createdAt: boundary,
      },
      select: { id: true },
    });
    const email = await prisma.notificationLog.create({
      data: {
        type: "TEST",
        sentTo: "utc-filter@example.test",
        subject: emailSubject,
        sentAt: boundary,
      },
      select: { id: true },
    });

    try {
      const includedAssessments = await listAssessments({
        fromDate: "2026-03-10",
        toDate: "2026-03-10",
      });
      expect(
        includedAssessments.assessments.some((row) => row.id === assessment.id),
      ).toBe(true);
      const excludedAssessments = await listAssessments({
        fromDate: "2026-03-11",
        toDate: "2026-03-11",
      });
      expect(
        excludedAssessments.assessments.some((row) => row.id === assessment.id),
      ).toBe(false);

      const includedAudit = await listAuditLogs({
        fromDate: "2026-03-10",
        toDate: "2026-03-10",
        pageSize: 1000,
      });
      expect(includedAudit.entries.some((row) => row.id === audit.id)).toBe(
        true,
      );
      const excludedAudit = await listAuditLogs({
        fromDate: "2026-03-11",
        toDate: "2026-03-11",
        pageSize: 1000,
      });
      expect(excludedAudit.entries.some((row) => row.id === audit.id)).toBe(
        false,
      );

      const includedEmail = await listEmailLogs({
        fromDate: "2026-03-10",
        toDate: "2026-03-10",
        pageSize: 1000,
      });
      expect(includedEmail.entries.some((row) => row.id === email.id)).toBe(
        true,
      );
      const excludedEmail = await listEmailLogs({
        fromDate: "2026-03-11",
        toDate: "2026-03-11",
        pageSize: 1000,
      });
      expect(excludedEmail.entries.some((row) => row.id === email.id)).toBe(
        false,
      );
    } finally {
      await prisma.notificationLog.deleteMany({
        where: { id: email.id },
      });
      await prisma.auditLog.deleteMany({ where: { id: audit.id } });
      await prisma.vendor.deleteMany({ where: { id: vendor.id } });
    }
  });
});
