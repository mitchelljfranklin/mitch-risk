import { beforeEach, describe, expect, it, vi } from "vitest";

import { PERMISSIONS } from "@/lib/permissions";

const mocks = vi.hoisted(() => ({
  authenticateRequestSafe: vi.fn(),
  getEvidence: vi.fn(),
  getAssessmentVisibilityContext: vi.fn(),
  read: vi.fn(),
}));

vi.mock("@/lib/api-auth", () => ({
  authResultHasPermission: (
    auth: { permissions: string[] },
    permission: string,
  ) => auth.permissions.includes(permission),
}));
vi.mock("@/lib/api-auth-safe", () => ({
  authenticateRequestSafe: mocks.authenticateRequestSafe,
}));
vi.mock("@/lib/db/assessments", () => ({
  getEvidence: mocks.getEvidence,
  getAssessmentVisibilityContext: mocks.getAssessmentVisibilityContext,
}));
vi.mock("@/lib/storage", () => ({
  storage: { read: mocks.read },
}));

import { GET } from "@/app/api/files/[evidenceId]/route";

function auth(permissions: string[]) {
  return { userId: "u1", roleId: "r1", permissions, method: "session" };
}

describe("GET /api/files/{evidenceId}", () => {
  beforeEach(() => {
    mocks.authenticateRequestSafe.mockReset();
    mocks.getEvidence.mockReset();
    mocks.getAssessmentVisibilityContext.mockReset();
    mocks.read.mockReset();
  });

  it("returns a JSON 403 without assessments:view", async () => {
    mocks.authenticateRequestSafe.mockResolvedValueOnce(
      auth([PERMISSIONS.VENDORS_VIEW]),
    );
    const response = await GET(new Request("http://localhost/api/files/e1"), {
      params: Promise.resolve({ evidenceId: "e1" }),
    });
    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({ error: "Forbidden" });
  });

  it("returns JSON 404 envelopes for missing records and files", async () => {
    mocks.authenticateRequestSafe.mockResolvedValue(
      auth([PERMISSIONS.ASSESSMENTS_VIEW]),
    );
    mocks.getEvidence.mockResolvedValueOnce(null);
    const missingRecord = await GET(
      new Request("http://localhost/api/files/e1"),
      { params: Promise.resolve({ evidenceId: "e1" }) },
    );
    expect(missingRecord.status).toBe(404);
    await expect(missingRecord.json()).resolves.toEqual({ error: "Not found" });

    mocks.getEvidence.mockResolvedValueOnce({
      id: "e1",
      storageKey: "mitch-risk/evidence/e1.pdf",
      fileName: "e1.pdf",
      mimeType: "application/pdf",
      sizeBytes: 5,
    });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.read.mockRejectedValueOnce(new Error("missing"));
    const missingFile = await GET(
      new Request("http://localhost/api/files/e1"),
      { params: Promise.resolve({ evidenceId: "e1" }) },
    );
    expect(missingFile.status).toBe(404);
    await expect(missingFile.json()).resolves.toEqual({
      error: "File not found",
    });
    errorSpy.mockRestore();
  });

  it("returns 404 for evidence attached to a conditionally hidden question", async () => {
    mocks.authenticateRequestSafe.mockResolvedValueOnce(
      auth([PERMISSIONS.ASSESSMENTS_VIEW]),
    );
    mocks.getEvidence.mockResolvedValueOnce({
      id: "e1",
      assessmentId: "a1",
      assessmentQuestionId: "q2",
      storageKey: "mitch-risk/evidence/e1.pdf",
      fileName: "e1.pdf",
      mimeType: "application/pdf",
      sizeBytes: 5,
    });
    mocks.getAssessmentVisibilityContext.mockResolvedValueOnce({
      questions: [
        { id: "q1", conditionalLogic: null },
        {
          id: "q2",
          conditionalLogic: {
            match: "all",
            rules: [{ questionId: "q1", operator: "equals", value: "YES" }],
          },
        },
      ],
      responses: [
        {
          assessmentQuestionId: "q1",
          value: "NO",
          isNotApplicable: false,
        },
      ],
    });
    const response = await GET(new Request("http://localhost/api/files/e1"), {
      params: Promise.resolve({ evidenceId: "e1" }),
    });
    expect(response.status).toBe(404);
    expect(mocks.read).not.toHaveBeenCalled();
  });

  it("returns the file with the actual body Content-Length", async () => {
    mocks.authenticateRequestSafe.mockResolvedValueOnce(
      auth([PERMISSIONS.ASSESSMENTS_VIEW]),
    );
    mocks.getEvidence.mockResolvedValueOnce({
      id: "e1",
      storageKey: "mitch-risk/evidence/e1.pdf",
      fileName: "e1.pdf",
      mimeType: "application/pdf",
      sizeBytes: 500,
    });
    mocks.read.mockResolvedValueOnce(Buffer.from("hello"));
    const response = await GET(
      new Request("http://localhost/api/files/e1?inline=true"),
      { params: Promise.resolve({ evidenceId: "e1" }) },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Length")).toBe("5");
    expect(mocks.authenticateRequestSafe).toHaveBeenCalledWith(
      expect.any(Request),
      { applySessionRateLimit: false },
    );
    await expect(response.text()).resolves.toBe("hello");
  });
});
