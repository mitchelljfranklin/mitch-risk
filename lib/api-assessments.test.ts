/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it, vi } from "vitest";

import { PERMISSIONS } from "@/lib/permissions";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/api-auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api-auth")>();
  return { ...actual, authenticateRequest: vi.fn() };
});

vi.mock("@/lib/db/assessments", () => ({
  listAssessments: vi.fn(),
  listAssessmentsForExport: vi.fn(),
  getAssessment: vi.fn(),
}));

vi.mock("@/lib/db/vendors", () => ({
  getVendor: vi.fn(),
}));

vi.mock("@/lib/db/frameworks", () => ({
  listSharedResponsibilityControlIds: vi.fn(),
}));

import { type AuthResult, authenticateRequest } from "@/lib/api-auth";
import { GET as listAssessmentsHandler } from "@/app/api/v1/assessments/route";
import { GET as getAssessmentHandler } from "@/app/api/v1/assessments/[assessmentId]/route";
import { GET as vendorAssessmentHandler } from "@/app/api/v1/vendors/[vendorId]/assessments/route";
import {
  listAssessments,
  listAssessmentsForExport,
  getAssessment,
} from "@/lib/db/assessments";
import { getVendor } from "@/lib/db/vendors";
import { listSharedResponsibilityControlIds } from "@/lib/db/frameworks";

const mockedAuth = vi.mocked(authenticateRequest);
const mockedList = vi.mocked(listAssessments);
const mockedListExport = vi.mocked(listAssessmentsForExport);
const mockedGet = vi.mocked(getAssessment);
const mockedGetVendor = vi.mocked(getVendor);
const mockedSharedControlIds = vi.mocked(listSharedResponsibilityControlIds);

function auth(permissions: string[]): AuthResult {
  return { userId: "user-1", roleId: "role-1", permissions, method: "session" };
}

describe("GET /v1/assessments", () => {
  it("returns 401 when unauthenticated", async () => {
    mockedAuth.mockResolvedValueOnce(null);
    const response = await listAssessmentsHandler(
      new Request("http://localhost/api/v1/assessments"),
    );
    expect(response.status).toBe(401);
  });

  it("returns 403 without assessments:view", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.VENDORS_VIEW]));
    const response = await listAssessmentsHandler(
      new Request("http://localhost/api/v1/assessments"),
    );
    expect(response.status).toBe(403);
  });

  it("returns paginated assessment list", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.ASSESSMENTS_VIEW]));
    mockedList.mockResolvedValueOnce({
      assessments: [
        {
          id: "a1",
          title: "Test Assessment",
          vendorId: "v1",
          vendor: { name: "TestCo" },
          status: "COMPLETED",
          score: 0.85,
          dueDate: new Date(),
          sentAt: new Date(),
          submittedAt: new Date(),
          template: { name: "Standard", version: 1 },
          reviewer: { name: "Reviewer" },
          recurrence: "ANNUAL",
          nextRunAt: new Date("2027-06-15T00:00:00Z"),
        } as any,
      ],
      totalCount: 1,
      page: 1,
      pageSize: 25,
    });
    const response = await listAssessmentsHandler(
      new Request("http://localhost/api/v1/assessments"),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.totalCount).toBe(1);
    expect(body.entries[0].title).toBe("Test Assessment");
    expect(body.entries[0].recurrence).toBe("ANNUAL");
    expect(body.entries[0].nextRunAt).toBe("2027-06-15T00:00:00.000Z");
  });

  it("sanitises invalid list filters before querying", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.ASSESSMENTS_VIEW]));
    mockedList.mockResolvedValueOnce({
      assessments: [],
      totalCount: 0,
      page: 1,
      pageSize: 10,
    });
    const response = await listAssessmentsHandler(
      new Request(
        "http://localhost/api/v1/assessments?status=BOGUS&fromDate=2026-02-31&toDate=2026-06-01&vendorId=" +
          "v".repeat(101) +
          "&overdue=true&page=3",
      ),
    );
    expect(response.status).toBe(200);
    expect(mockedList).toHaveBeenLastCalledWith({
      query: undefined,
      status: undefined,
      vendorId: undefined,
      fromDate: undefined,
      toDate: "2026-06-01",
      overdue: true,
      page: 3,
      pageSize: 25,
    });
  });

  it("forwards a valid pageSize and caps it at 1000", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.ASSESSMENTS_VIEW]));
    mockedList.mockResolvedValueOnce({
      assessments: [],
      totalCount: 0,
      page: 1,
      pageSize: 500,
    });
    await listAssessmentsHandler(
      new Request(
        "http://localhost/api/v1/assessments?pageSize=500&status=COMPLETED",
      ),
    );
    expect(mockedList).toHaveBeenLastCalledWith(
      expect.objectContaining({ pageSize: 500, status: "COMPLETED" }),
    );

    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.ASSESSMENTS_VIEW]));
    mockedList.mockResolvedValueOnce({
      assessments: [],
      totalCount: 0,
      page: 1,
      pageSize: 1000,
    });
    await listAssessmentsHandler(
      new Request("http://localhost/api/v1/assessments?pageSize=5000"),
    );
    expect(mockedList).toHaveBeenLastCalledWith(
      expect.objectContaining({ pageSize: 1000 }),
    );
  });

  it("returns CSV when format=csv with ISO dates and all headers", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.ASSESSMENTS_VIEW]));
    mockedListExport.mockResolvedValueOnce([
      {
        id: "a1",
        title: "Annual review",
        vendorId: "v1",
        vendor: { name: "TestCo" },
        status: "COMPLETED",
        score: 0.85,
        dueDate: new Date("2026-06-30T00:00:00Z"),
        sentAt: new Date("2026-06-01T00:00:00Z"),
        submittedAt: new Date("2026-06-15T00:00:00Z"),
        template: { name: "Standard", version: 2 },
        reviewer: { name: "Reviewer" },
        recurrence: "ANNUAL",
        nextRunAt: new Date("2027-06-15T00:00:00Z"),
      } as any,
    ]);
    const response = await listAssessmentsHandler(
      new Request("http://localhost/api/v1/assessments?format=csv"),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toContain("text/csv");
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    expect(Array.from(bytes.slice(3, 6))).not.toEqual([0xef, 0xbb, 0xbf]);
    const text = new TextDecoder().decode(bytes);
    const [header, row] = text.replace(/^\uFEFF/, "").split("\n");
    expect(header).toBe(
      '"id","title","vendorId","vendorName","status","score","dueDate","sentAt","submittedAt","templateName","templateVersion","reviewerName","recurrence","nextRunAt"',
    );
    expect(row).toContain('"2026-06-30"');
    expect(row).toContain('"2026-06-01"');
    expect(row).toContain('"2026-06-15"');
    expect(row).toContain('"2027-06-15"');
    expect(row).toContain('"ANNUAL"');
    expect(row).toContain('"2"');
  });

  it("neutralises formula prefixes and newlines in CSV cells", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.ASSESSMENTS_VIEW]));
    mockedListExport.mockResolvedValueOnce([
      {
        id: "a1",
        title: '=HYPERLINK("https://attacker.test")',
        vendorId: "v1",
        vendor: { name: "+cmd|' /C calc'!A0" },
        status: "COMPLETED",
        score: 0.5,
        dueDate: new Date(),
        sentAt: new Date(),
        submittedAt: new Date(),
        template: { name: "Standard\nInjected", version: 1 },
        reviewer: { name: "@SUM(1+1)" },
        recurrence: "NONE",
        nextRunAt: null,
      } as any,
    ]);
    const response = await listAssessmentsHandler(
      new Request("http://localhost/api/v1/assessments?format=csv"),
    );
    const text = await response.text();

    expect(text).toContain("\"'=HYPERLINK");
    expect(text).toContain("\"'+cmd");
    expect(text).toContain("\"'@SUM");
    expect(text).toContain("Injected");
    expect(text).not.toContain('"=HYPERLINK');
  });
});

describe("GET /v1/assessments/{assessmentId}", () => {
  it("returns 404 when not found", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.ASSESSMENTS_VIEW]));
    mockedGet.mockResolvedValueOnce(null);
    const response = await getAssessmentHandler(
      new Request("http://localhost/api/v1/assessments/a1"),
      { params: Promise.resolve({ assessmentId: "a1" }) },
    );
    expect(response.status).toBe(404);
  });

  it("returns shared control IDs, evidence, conditional logic, and comment associations", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.ASSESSMENTS_VIEW]));
    mockedGet.mockResolvedValueOnce({
      id: "a1",
      title: "Annual review",
      status: "COMPLETED",
      score: 0.9,
      dueDate: new Date("2026-06-30T00:00:00Z"),
      sentAt: new Date("2026-06-01T00:00:00Z"),
      submittedAt: new Date("2026-06-15T00:00:00Z"),
      completedAt: new Date("2026-06-18T00:00:00Z"),
      createdAt: new Date("2026-05-20T00:00:00Z"),
      recurrence: "ANNUAL",
      nextRunAt: new Date("2027-06-15T00:00:00Z"),
      vendor: {
        id: "v1",
        name: "Acme",
        contactName: "Dana",
        contactEmail: "dana@example.test",
        tier: "HIGH",
      },
      template: { name: "Core", version: 2 },
      reviewer: { id: "u1", name: "Alex", email: "alex@example.test" },
      questions: [
        {
          id: "q1",
          sectionTitle: "Access",
          text: "MFA?",
          helpText: null,
          type: "YES_NO",
          riskWeight: "HIGH",
          required: true,
          expectedAnswer: "YES",
          options: null,
          conditionalLogic: { match: "all", rules: [] },
          order: 0,
          controlIds: ["c1", "c2"],
        },
        {
          id: "q2",
          sectionTitle: "Access",
          text: "Hidden follow-up?",
          helpText: null,
          type: "FREE_TEXT",
          riskWeight: "LOW",
          required: false,
          expectedAnswer: null,
          options: null,
          conditionalLogic: {
            match: "all",
            rules: [{ questionId: "q1", operator: "equals", value: "NO" }],
          },
          order: 1,
          controlIds: ["c3"],
        },
      ],
      responses: [
        {
          assessmentQuestionId: "q1",
          value: "YES",
          isNotApplicable: false,
          isCompliant: true,
          weightedScore: 6,
          maxScore: 6,
          review: {
            decision: "APPROVED",
            note: "Looks good",
            reviewer: { name: "Alex", email: "alex@example.test" },
          },
        },
        {
          assessmentQuestionId: "q2",
          value: "stale hidden answer",
          isNotApplicable: false,
          isCompliant: null,
          weightedScore: 0,
          maxScore: 0,
          review: {
            decision: "APPROVED",
            note: "Hidden review",
            reviewer: { name: "Alex", email: "alex@example.test" },
          },
        },
      ],
      evidence: [
        {
          id: "e1",
          assessmentQuestionId: "q1",
          fileName: "policy.pdf",
          storageKey: "mitch-risk/evidence/secret.pdf",
          mimeType: "application/pdf",
          sizeBytes: 123,
          note: "Policy",
          createdAt: new Date("2026-06-10T00:00:00Z"),
        },
        {
          id: "e2",
          assessmentQuestionId: "q2",
          fileName: "hidden.pdf",
          storageKey: "mitch-risk/evidence/hidden.pdf",
          mimeType: "application/pdf",
          sizeBytes: 50,
          note: "Hidden evidence",
          createdAt: new Date("2026-06-10T00:00:00Z"),
        },
      ],
      findings: [],
      comments: [
        {
          id: "cm1",
          assessmentQuestionId: "q1",
          parentId: null,
          authorType: "STAFF",
          authorName: "Alex",
          body: "Internal note",
          visibility: "INTERNAL",
          createdAt: new Date("2026-06-11T00:00:00Z"),
          replies: [
            {
              id: "cm2",
              assessmentQuestionId: "q1",
              parentId: "cm1",
              authorType: "VENDOR",
              authorName: "Dana",
              body: "Reply",
              visibility: "VENDOR",
              createdAt: new Date("2026-06-12T00:00:00Z"),
            },
          ],
        },
        {
          id: "cm2",
          assessmentQuestionId: "q1",
          parentId: "cm1",
          authorType: "VENDOR",
          authorName: "Dana",
          body: "Reply",
          visibility: "VENDOR",
          createdAt: new Date("2026-06-12T00:00:00Z"),
          replies: [],
        },
        {
          id: "cm3",
          assessmentQuestionId: "q2",
          parentId: null,
          authorType: "STAFF",
          authorName: "Alex",
          body: "Hidden question note",
          visibility: "INTERNAL",
          createdAt: new Date("2026-06-12T00:00:00Z"),
          replies: [],
        },
      ],
    } as any);
    mockedSharedControlIds.mockResolvedValueOnce(["c2"]);

    const response = await getAssessmentHandler(
      new Request("http://localhost/api/v1/assessments/a1"),
      { params: Promise.resolve({ assessmentId: "a1" }) },
    );

    expect(response.status).toBe(200);
    expect(mockedSharedControlIds).toHaveBeenCalledWith(["c1", "c2"]);
    const body = await response.json();
    expect(body.nextRunAt).toBe("2027-06-15T00:00:00.000Z");
    expect(body.questions).toHaveLength(1);
    expect(body.questions[0].id).toBe("q1");
    expect(body.questions[0].sharedControlIds).toEqual(["c2"]);
    expect(body.questions[0].conditionalLogic).toEqual({
      match: "all",
      rules: [],
    });
    expect(body.questions[0].response.review.reviewer).toEqual({
      name: "Alex",
      email: "alex@example.test",
    });
    expect(body.evidence).toEqual([
      {
        id: "e1",
        assessmentQuestionId: "q1",
        fileName: "policy.pdf",
        mimeType: "application/pdf",
        sizeBytes: 123,
        note: "Policy",
        createdAt: "2026-06-10T00:00:00.000Z",
      },
    ]);
    expect(body.evidence).toHaveLength(1);
    expect(body.comments).toHaveLength(1);
    expect(body.comments[0]).toMatchObject({
      id: "cm1",
      assessmentQuestionId: "q1",
      parentId: null,
      visibility: "INTERNAL",
    });
    expect(body.comments[0].replies[0]).toMatchObject({
      assessmentQuestionId: "q1",
      parentId: "cm1",
      visibility: "VENDOR",
    });
  });
});

describe("GET /v1/vendors/{vendorId}/assessments", () => {
  it("requires both vendors:view and assessments:view", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.VENDORS_VIEW]));
    const response = await vendorAssessmentHandler(
      new Request("http://localhost/api/v1/vendors/v1/assessments"),
      { params: Promise.resolve({ vendorId: "v1" }) },
    );
    expect(response.status).toBe(403);
    expect(mockedGetVendor).not.toHaveBeenCalled();
  });

  it("returns 404 when vendor not found", async () => {
    mockedAuth.mockResolvedValueOnce(
      auth([PERMISSIONS.VENDORS_VIEW, PERMISSIONS.ASSESSMENTS_VIEW]),
    );
    mockedGetVendor.mockResolvedValueOnce(null);
    const response = await vendorAssessmentHandler(
      new Request("http://localhost/api/v1/vendors/v1/assessments"),
      { params: Promise.resolve({ vendorId: "v1" }) },
    );
    expect(response.status).toBe(404);
  });

  it("sanitises the status and page filters and includes vendor fields", async () => {
    mockedAuth.mockResolvedValueOnce(
      auth([PERMISSIONS.VENDORS_VIEW, PERMISSIONS.ASSESSMENTS_VIEW]),
    );
    mockedGetVendor.mockResolvedValueOnce({
      id: "v1",
      name: "Vendor",
    } as any);
    mockedList.mockResolvedValueOnce({
      assessments: [
        {
          id: "a1",
          title: "Review",
          vendorId: "v1",
          status: "COMPLETED",
          score: 0.8,
          dueDate: null,
          sentAt: null,
          submittedAt: null,
          template: null,
          reviewer: null,
          recurrence: "NONE",
          nextRunAt: null,
        } as any,
      ],
      totalCount: 1,
      page: 1,
      pageSize: 50,
    });
    const response = await vendorAssessmentHandler(
      new Request(
        "http://localhost/api/v1/vendors/v1/assessments?status=BOGUS&page=-5&pageSize=50",
      ),
      { params: Promise.resolve({ vendorId: "v1" }) },
    );
    expect(response.status).toBe(200);
    expect(mockedList).toHaveBeenLastCalledWith({
      vendorId: "v1",
      status: undefined,
      page: 1,
      pageSize: 50,
    });
    const body = await response.json();
    expect(body.entries[0]).toMatchObject({
      id: "a1",
      vendorId: "v1",
      vendorName: "Vendor",
    });
  });
});
