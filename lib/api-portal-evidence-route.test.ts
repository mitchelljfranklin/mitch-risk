import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  headers: vi.fn(),
  rateLimitWithRetryAfter: vi.fn(),
  authorizePortalAccess: vi.fn(),
  getEvidence: vi.fn(),
  getAssessmentVisibilityContext: vi.fn(),
  storageRead: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: mocks.headers }));
vi.mock("@/lib/rate-limit", () => ({
  rateLimitWithRetryAfter: mocks.rateLimitWithRetryAfter,
}));
vi.mock("@/lib/portal-access", () => ({
  authorizePortalAccess: mocks.authorizePortalAccess,
}));
vi.mock("@/lib/db/assessments", () => ({
  getEvidence: mocks.getEvidence,
  getAssessmentVisibilityContext: mocks.getAssessmentVisibilityContext,
}));
vi.mock("@/lib/storage", () => ({
  storage: { read: mocks.storageRead },
}));

import { GET } from "@/app/api/portal/[token]/files/[evidenceId]/route";

const params = Promise.resolve({ token: "portal-token", evidenceId: "ev-1" });
const request = new Request(
  "http://localhost/api/portal/portal-token/files/ev-1?inline=true",
);

function expectPrivateErrorHeaders(response: Response): void {
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(response.headers.get("vary")).toBe("Authorization, Cookie");
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) {
    mock.mockReset();
  }
  mocks.headers.mockResolvedValue(new Headers());
  mocks.rateLimitWithRetryAfter.mockReturnValue({
    allowed: true,
    retryAfterSeconds: 60,
  });
  mocks.authorizePortalAccess.mockResolvedValue({
    ok: true,
    assessment: { id: "assessment-1" },
  });
  mocks.getEvidence.mockResolvedValue({
    id: "ev-1",
    assessmentId: "assessment-1",
    assessmentQuestionId: null,
    storageKey: "mitch-risk/evidence/ev-1",
    fileName: "evidence.pdf",
    mimeType: "application/pdf",
    sizeBytes: 5,
  });
  mocks.storageRead.mockResolvedValue(Buffer.from("%PDF-"));
});

describe("portal evidence file route", () => {
  it("returns a standardized 429 with private cache headers and Retry-After", async () => {
    mocks.rateLimitWithRetryAfter.mockReturnValue({
      allowed: false,
      retryAfterSeconds: 17,
    });

    const response = await GET(request, { params });

    expect(response.status).toBe(429);
    await expect(response.json()).resolves.toEqual({
      error: "Too many requests",
    });
    expectPrivateErrorHeaders(response);
    expect(response.headers.get("retry-after")).toBe("17");
    expect(mocks.rateLimitWithRetryAfter).toHaveBeenCalledWith(
      "portal-file",
      "unknown",
      240,
    );
    expect(mocks.authorizePortalAccess).not.toHaveBeenCalled();
  });

  it("returns standardized private 404 responses for invalid access or evidence", async () => {
    mocks.authorizePortalAccess.mockResolvedValueOnce({ ok: false });
    const denied = await GET(request, { params });
    expect(denied.status).toBe(404);
    await expect(denied.json()).resolves.toEqual({ error: "Not found" });
    expectPrivateErrorHeaders(denied);

    mocks.getEvidence.mockResolvedValueOnce(null);
    const missing = await GET(request, { params });
    expect(missing.status).toBe(404);
    await expect(missing.json()).resolves.toEqual({ error: "Not found" });
    expectPrivateErrorHeaders(missing);
  });

  it("returns private 404 for evidence attached to a conditionally hidden question", async () => {
    mocks.getEvidence.mockResolvedValueOnce({
      id: "ev-1",
      assessmentId: "assessment-1",
      assessmentQuestionId: "question-2",
      storageKey: "mitch-risk/evidence/ev-1",
      fileName: "evidence.pdf",
      mimeType: "application/pdf",
      sizeBytes: 5,
    });
    mocks.getAssessmentVisibilityContext.mockResolvedValueOnce({
      questions: [
        { id: "question-1", conditionalLogic: null },
        {
          id: "question-2",
          conditionalLogic: {
            match: "all",
            rules: [
              { questionId: "question-1", operator: "equals", value: "YES" },
            ],
          },
        },
      ],
      responses: [
        {
          assessmentQuestionId: "question-1",
          value: "NO",
          isNotApplicable: false,
        },
      ],
    });

    const response = await GET(request, { params });

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: "Not found" });
    expectPrivateErrorHeaders(response);
    expect(mocks.storageRead).not.toHaveBeenCalled();
  });

  it("logs and returns a private 404 when storage cannot read the evidence", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.storageRead.mockRejectedValueOnce(new Error("disk offline"));

    const response = await GET(request, { params });

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({
      error: "File not found",
    });
    expectPrivateErrorHeaders(response);
    expect(errorSpy).toHaveBeenCalledWith(
      "Error reading portal evidence file ev-1:",
      "disk offline",
    );
    errorSpy.mockRestore();
  });

  it("converts unexpected errors into a private generic 500 envelope", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.getEvidence.mockRejectedValueOnce(new Error("db down"));

    const response = await GET(request, { params });

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({
      error: "Internal error",
    });
    expectPrivateErrorHeaders(response);
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("serves visible evidence with private no-store headers", async () => {
    const response = await GET(request, { params });

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("vary")).toContain("Cookie");
    expect(Buffer.from(await response.arrayBuffer()).toString()).toBe("%PDF-");
  });
});
