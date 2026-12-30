import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getAssessment } from "@/lib/db/assessments";
import { listComments } from "@/lib/db/collaboration";
import {
  listActionsByVendor,
  listAllResponsibilityActions,
} from "@/lib/db/customer-responsibility";
import { listControls, listFrameworks } from "@/lib/db/frameworks";
import { listPublishedTemplates, listTemplates } from "@/lib/db/templates";
import {
  listPublishedTrustCenterBadges,
  listTrustCenterBadges,
  listTrustCenterDocuments,
  listTrustCenterSections,
  listTrustCenterSubprocessors,
} from "@/lib/db/trust-center";
import {
  getVendor,
  getVendorReportAssessments,
  listVendorOptions,
} from "@/lib/db/vendors";
import { prisma } from "@/lib/prisma";

const PREFIX = `Order ${randomUUID()}`;
const SAME_TIME = new Date("2026-01-01T00:00:00.000Z");

async function cleanup(): Promise<void> {
  await prisma.vendor.deleteMany({
    where: { id: { startsWith: PREFIX } },
  });
  await prisma.attachment.deleteMany({
    where: {
      entityType: "TrustCenterDocument",
      entityId: { startsWith: PREFIX },
    },
  });
  await prisma.trustCenterBadge.deleteMany({
    where: { id: { startsWith: PREFIX } },
  });
  await prisma.trustCenterDocument.deleteMany({
    where: { id: { startsWith: PREFIX } },
  });
  await prisma.trustCenterSubprocessor.deleteMany({
    where: { id: { startsWith: PREFIX } },
  });
  await prisma.trustCenterSection.deleteMany({
    where: { id: { startsWith: PREFIX } },
  });
  await prisma.template.deleteMany({
    where: { id: { startsWith: PREFIX } },
  });
  await prisma.framework.deleteMany({
    where: { id: { startsWith: PREFIX } },
  });
}

beforeAll(cleanup);

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("deterministic list tie-breakers (integration)", () => {
  it("orders tied vendors, assessments, findings, and comments by id", async () => {
    const vendorIdA = `${PREFIX}-vendor-a`;
    const vendorIdB = `${PREFIX}-vendor-b`;
    const tiedVendorName = `${PREFIX} Tied Vendor`;
    await prisma.vendor.createMany({
      data: [
        {
          id: vendorIdA,
          name: tiedVendorName,
          contactEmail: "order-a@example.test",
          createdAt: SAME_TIME,
        },
        {
          id: vendorIdB,
          name: tiedVendorName,
          contactEmail: "order-b@example.test",
          createdAt: SAME_TIME,
        },
      ],
    });

    const vendorIds = await listVendorOptions().then((vendors) =>
      vendors
        .filter((vendor) => vendor.id.startsWith(PREFIX))
        .map((vendor) => vendor.id),
    );
    expect(vendorIds).toEqual([vendorIdA, vendorIdB]);

    const assessmentIdA = `${PREFIX}-assessment-a`;
    const assessmentIdB = `${PREFIX}-assessment-b`;
    await prisma.assessment.createMany({
      data: [
        {
          id: assessmentIdA,
          vendorId: vendorIdA,
          title: "Order A",
          createdAt: SAME_TIME,
        },
        {
          id: assessmentIdB,
          vendorId: vendorIdA,
          title: "Order B",
          createdAt: SAME_TIME,
        },
      ],
    });

    const vendor = await getVendor(vendorIdA);
    expect(vendor?.assessments.map((assessment) => assessment.id)).toEqual([
      assessmentIdB,
      assessmentIdA,
    ]);
    expect(
      (await getVendorReportAssessments(vendorIdA)).map(
        (assessment) => assessment.id,
      ),
    ).toEqual([assessmentIdB, assessmentIdA]);

    const findingIdA = `${PREFIX}-finding-a`;
    const findingIdB = `${PREFIX}-finding-b`;
    await prisma.finding.createMany({
      data: [
        {
          id: findingIdA,
          assessmentId: assessmentIdA,
          controlCodes: [],
          severity: "HIGH",
          title: "Finding A",
          description: "Finding A",
          createdAt: SAME_TIME,
        },
        {
          id: findingIdB,
          assessmentId: assessmentIdA,
          controlCodes: [],
          severity: "HIGH",
          title: "Finding B",
          description: "Finding B",
          createdAt: SAME_TIME,
        },
      ],
    });

    const commentIdA = `${PREFIX}-comment-a`;
    const commentIdB = `${PREFIX}-comment-b`;
    const replyIdA = `${PREFIX}-reply-a`;
    const replyIdB = `${PREFIX}-reply-b`;
    await prisma.comment.createMany({
      data: [
        {
          id: commentIdA,
          assessmentId: assessmentIdA,
          authorType: "STAFF",
          authorName: "Tester",
          body: "Comment A",
          visibility: "INTERNAL",
          createdAt: SAME_TIME,
        },
        {
          id: commentIdB,
          assessmentId: assessmentIdA,
          authorType: "STAFF",
          authorName: "Tester",
          body: "Comment B",
          visibility: "INTERNAL",
          createdAt: SAME_TIME,
        },
        {
          id: replyIdA,
          assessmentId: assessmentIdA,
          parentId: commentIdA,
          authorType: "STAFF",
          authorName: "Tester",
          body: "Reply A",
          visibility: "INTERNAL",
          createdAt: SAME_TIME,
        },
        {
          id: replyIdB,
          assessmentId: assessmentIdA,
          parentId: commentIdA,
          authorType: "STAFF",
          authorName: "Tester",
          body: "Reply B",
          visibility: "INTERNAL",
          createdAt: SAME_TIME,
        },
      ],
    });

    const assessment = await getAssessment(assessmentIdA);
    expect(assessment?.findings.map((finding) => finding.id)).toEqual([
      findingIdA,
      findingIdB,
    ]);
    expect(assessment?.comments.map((comment) => comment.id)).toEqual([
      commentIdA,
      commentIdB,
      replyIdA,
      replyIdB,
    ]);
    const firstComment = assessment?.comments.find(
      (comment) => comment.id === commentIdA,
    );
    expect(firstComment?.replies.map((reply) => reply.id)).toEqual([
      replyIdA,
      replyIdB,
    ]);
    expect(
      (await listComments(assessmentIdA)).map((comment) => comment.id),
    ).toEqual([commentIdA, commentIdB, replyIdA, replyIdB]);
  });

  it("orders tied templates, frameworks, controls, and responsibility actions by id", async () => {
    const templateName = `${PREFIX} Tied Template`;
    await prisma.template.createMany({
      data: [
        {
          id: `${PREFIX}-template-a`,
          name: templateName,
          version: 1,
          status: "PUBLISHED",
          createdAt: SAME_TIME,
        },
        {
          id: `${PREFIX}-template-b`,
          name: templateName,
          version: 1,
          status: "PUBLISHED",
          createdAt: SAME_TIME,
        },
      ],
    });
    const templateIds = (templates: { id: string }[]) =>
      templates
        .filter((template) => template.id.startsWith(PREFIX))
        .map((template) => template.id);
    expect(templateIds(await listTemplates())).toEqual([
      `${PREFIX}-template-a`,
      `${PREFIX}-template-b`,
    ]);
    expect(templateIds(await listPublishedTemplates())).toEqual([
      `${PREFIX}-template-a`,
      `${PREFIX}-template-b`,
    ]);

    const frameworkName = `${PREFIX} Framework`;
    const frameworkA = await prisma.framework.create({
      data: {
        id: `${PREFIX}-framework-a`,
        name: frameworkName,
        version: "1.0",
      },
    });
    const frameworkB = await prisma.framework.create({
      data: {
        id: `${PREFIX}-framework-b`,
        name: frameworkName,
        version: "2.0",
      },
    });
    const frameworkIds = (await listFrameworks())
      .filter((framework) => framework.id.startsWith(PREFIX))
      .map((framework) => framework.id);
    expect(frameworkIds).toEqual([frameworkA.id, frameworkB.id]);

    await prisma.control.createMany({
      data: [
        {
          id: `${PREFIX}-control-a`,
          frameworkId: frameworkA.id,
          domain: "General",
          code: "B-1",
          title: "Control B",
          guidance: "",
          order: 0,
        },
        {
          id: `${PREFIX}-control-b`,
          frameworkId: frameworkA.id,
          domain: "General",
          code: "A-1",
          title: "Control A",
          guidance: "",
          order: 0,
        },
      ],
    });
    expect(
      (await listControls(frameworkA.id)).map((control) => control.id),
    ).toEqual([`${PREFIX}-control-a`, `${PREFIX}-control-b`]);

    const vendor = await prisma.vendor.create({
      data: {
        id: `${PREFIX}-action-vendor`,
        name: `${PREFIX} Action Vendor`,
        contactEmail: "order-actions@example.test",
      },
    });
    await prisma.customerResponsibilityAction.createMany({
      data: [
        {
          id: `${PREFIX}-action-a`,
          vendorId: vendor.id,
          controlCode: "ORDER-1",
          frameworkName,
          controlTitle: "Order A",
          createdAt: SAME_TIME,
        },
        {
          id: `${PREFIX}-action-b`,
          vendorId: vendor.id,
          controlCode: "ORDER-2",
          frameworkName,
          controlTitle: "Order B",
          createdAt: SAME_TIME,
        },
      ],
    });
    expect(
      (await listActionsByVendor(vendor.id)).map((action) => action.id),
    ).toEqual([`${PREFIX}-action-a`, `${PREFIX}-action-b`]);
    expect(
      (await listAllResponsibilityActions(vendor.id)).map(
        (action) => action.id,
      ),
    ).toEqual([`${PREFIX}-action-a`, `${PREFIX}-action-b`]);
  });

  it("orders tied trust center rows and document attachments by id", async () => {
    await prisma.trustCenterBadge.createMany({
      data: [
        {
          id: `${PREFIX}-badge-a`,
          title: "Badge A",
          sortOrder: 0,
          createdAt: SAME_TIME,
        },
        {
          id: `${PREFIX}-badge-b`,
          title: "Badge B",
          sortOrder: 0,
          createdAt: SAME_TIME,
        },
      ],
    });
    await prisma.trustCenterDocument.createMany({
      data: [
        {
          id: `${PREFIX}-document-a`,
          title: "Document A",
          sortOrder: 0,
          createdAt: SAME_TIME,
        },
        {
          id: `${PREFIX}-document-b`,
          title: "Document B",
          sortOrder: 0,
          createdAt: SAME_TIME,
        },
      ],
    });
    await prisma.trustCenterSubprocessor.createMany({
      data: [
        {
          id: `${PREFIX}-subprocessor-a`,
          name: "Subprocessor A",
          sortOrder: 0,
          createdAt: SAME_TIME,
        },
        {
          id: `${PREFIX}-subprocessor-b`,
          name: "Subprocessor B",
          sortOrder: 0,
          createdAt: SAME_TIME,
        },
      ],
    });
    await prisma.trustCenterSection.createMany({
      data: [
        {
          id: `${PREFIX}-section-a`,
          title: "Section A",
          sortOrder: 0,
          createdAt: SAME_TIME,
        },
        {
          id: `${PREFIX}-section-b`,
          title: "Section B",
          sortOrder: 0,
          createdAt: SAME_TIME,
        },
      ],
    });
    await prisma.attachment.createMany({
      data: [
        {
          id: `${PREFIX}-attachment-a`,
          entityType: "TrustCenterDocument",
          entityId: `${PREFIX}-document-a`,
          fileName: "a.pdf",
          storageKey: "mitch-risk/test/order-a.pdf",
          mimeType: "application/pdf",
          sizeBytes: 1,
          createdAt: SAME_TIME,
        },
        {
          id: `${PREFIX}-attachment-b`,
          entityType: "TrustCenterDocument",
          entityId: `${PREFIX}-document-a`,
          fileName: "b.pdf",
          storageKey: "mitch-risk/test/order-b.pdf",
          mimeType: "application/pdf",
          sizeBytes: 1,
          createdAt: SAME_TIME,
        },
      ],
    });

    const ids = <T extends { id: string }>(rows: T[]) =>
      rows.filter((row) => row.id.startsWith(PREFIX)).map((row) => row.id);
    expect(ids(await listTrustCenterBadges())).toEqual([
      `${PREFIX}-badge-a`,
      `${PREFIX}-badge-b`,
    ]);
    await prisma.trustCenterBadge.updateMany({
      where: { id: { startsWith: PREFIX } },
      data: { published: true },
    });
    expect(
      (await listPublishedTrustCenterBadges())
        .filter((badge) => badge.id.startsWith(PREFIX))
        .map((badge) => badge.id),
    ).toEqual([`${PREFIX}-badge-a`, `${PREFIX}-badge-b`]);

    const documents = (await listTrustCenterDocuments()).filter((document) =>
      document.id.startsWith(PREFIX),
    );
    expect(documents.map((document) => document.id)).toEqual([
      `${PREFIX}-document-a`,
      `${PREFIX}-document-b`,
    ]);
    expect(documents[0]?.file?.attachmentId).toBe(`${PREFIX}-attachment-b`);
    expect(ids(await listTrustCenterSubprocessors())).toEqual([
      `${PREFIX}-subprocessor-a`,
      `${PREFIX}-subprocessor-b`,
    ]);
    expect(ids(await listTrustCenterSections())).toEqual([
      `${PREFIX}-section-a`,
      `${PREFIX}-section-b`,
    ]);
  });
});
