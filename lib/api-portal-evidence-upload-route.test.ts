import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getTranslations: vi.fn(),
  getClientIp: vi.fn(),
  getAssessmentSettings: vi.fn(),
  getFileSettings: vi.fn(),
  rateLimitWithRetryAfter: vi.fn(),
  authorizePortalAccess: vi.fn(),
  isPortalEditable: vi.fn(),
  getAssessmentQuestion: vi.fn(),
  getAssessmentVisibilityContext: vi.fn(),
  appendPortalEvidence: vi.fn(),
  storageSave: vi.fn(),
  storageDelete: vi.fn(),
}));

vi.mock("next-intl/server", () => ({
  getTranslations: mocks.getTranslations,
}));
vi.mock("@/lib/client-ip", () => ({ getClientIp: mocks.getClientIp }));
vi.mock("@/lib/settings", () => ({
  getAssessmentSettings: mocks.getAssessmentSettings,
  getFileSettings: mocks.getFileSettings,
}));
vi.mock("@/lib/rate-limit", () => ({
  rateLimitWithRetryAfter: mocks.rateLimitWithRetryAfter,
}));
vi.mock("@/lib/portal-access", () => ({
  authorizePortalAccess: mocks.authorizePortalAccess,
}));
vi.mock("@/lib/db/assessments", () => ({
  appendPortalEvidence: mocks.appendPortalEvidence,
  getAssessmentQuestion: mocks.getAssessmentQuestion,
  getAssessmentVisibilityContext: mocks.getAssessmentVisibilityContext,
  isPortalEditable: mocks.isPortalEditable,
}));
vi.mock("@/lib/storage", () => ({
  storage: {
    save: mocks.storageSave,
    delete: mocks.storageDelete,
  },
}));

import { POST } from "@/app/api/portal/[token]/evidence/route";
import { clearRateLimitConfigCache } from "@/lib/rate-limit-config";
import en from "../messages/en.json";
import es from "../messages/es.json";

const CLIENT_IP = "203.0.113.25";
const PORTAL_URL = "http://localhost/api/portal/portal-token/evidence";
const PDF_BYTES = Buffer.from("%PDF-1.4\n1 0 obj\n%%EOF\n");
const ASSESSMENT = {
  id: "assessment-1",
  status: "IN_PROGRESS",
  tokenExpiresAt: new Date("2030-01-01T00:00:00.000Z"),
};

function uploadRequest(
  options: {
    questionId?: string;
    file?: File | null;
    headers?: HeadersInit;
  } = {},
): Request {
  const formData = new FormData();
  formData.set("assessmentQuestionId", options.questionId ?? "question-1");
  if (options.file !== null) {
    formData.set(
      "file",
      options.file ??
        new File([new Uint8Array(PDF_BYTES)], "Evidence Report.pdf", {
          type: "application/pdf",
        }),
    );
  }
  return new Request(PORTAL_URL, {
    method: "POST",
    body: formData,
    headers: options.headers,
  });
}

async function invokeUpload(
  request: Request,
  token = "portal-token",
): Promise<Response> {
  return POST(request, { params: Promise.resolve({ token }) });
}

beforeEach(() => {
  clearRateLimitConfigCache();
  for (const mock of Object.values(mocks)) {
    mock.mockReset();
  }
  mocks.getTranslations.mockImplementation(async () => (key: string) => key);
  mocks.getClientIp.mockReturnValue(CLIENT_IP);
  mocks.getAssessmentSettings.mockResolvedValue({
    portalUploadsPerMin: 10,
  });
  mocks.getFileSettings.mockResolvedValue({
    maxUploadMb: 1,
    allowedExtensions: ["pdf"],
  });
  mocks.rateLimitWithRetryAfter.mockReturnValue({
    allowed: true,
    retryAfterSeconds: 60,
  });
  mocks.authorizePortalAccess.mockResolvedValue({
    ok: true,
    assessment: ASSESSMENT,
  });
  mocks.isPortalEditable.mockReturnValue(true);
  mocks.getAssessmentQuestion.mockResolvedValue({
    id: "question-1",
    assessmentId: ASSESSMENT.id,
    type: "FILE_UPLOAD",
  });
  mocks.getAssessmentVisibilityContext.mockResolvedValue({
    questions: [{ id: "question-1", conditionalLogic: null }],
    responses: [],
  });
  mocks.appendPortalEvidence.mockResolvedValue({
    ok: true,
    evidence: {
      id: "evidence-1",
      fileName: "Evidence Report.pdf",
      assessmentQuestionId: "question-1",
    },
    fileNames: ["Evidence Report.pdf"],
  });
  mocks.storageSave.mockResolvedValue(undefined);
  mocks.storageDelete.mockResolvedValue(undefined);
});

describe("portal evidence upload route", () => {
  it("rate-limits before reading settings, the body, or checking the portal token", async () => {
    mocks.rateLimitWithRetryAfter.mockReturnValueOnce({
      allowed: false,
      retryAfterSeconds: 42,
    });
    const request = uploadRequest();

    const response = await invokeUpload(request);

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("42");
    await expect(response.json()).resolves.toEqual({
      ok: false,
      error: en.Portal.upload.tooMany,
    });
    expect(mocks.getTranslations).not.toHaveBeenCalled();
    expect(mocks.rateLimitWithRetryAfter).toHaveBeenCalledWith(
      "upload-precheck",
      CLIENT_IP,
      10,
    );
    expect(mocks.getAssessmentSettings).not.toHaveBeenCalled();
    expect(mocks.authorizePortalAccess).not.toHaveBeenCalled();
    expect(request.bodyUsed).toBe(false);
  });

  it("localizes pre-auth upload throttling from request headers without server translations", async () => {
    mocks.rateLimitWithRetryAfter.mockReturnValueOnce({
      allowed: false,
      retryAfterSeconds: 42,
    });
    const request = uploadRequest({
      headers: { cookie: "NEXT_LOCALE=es" },
    });

    const response = await invokeUpload(request);

    expect(response.status).toBe(429);
    await expect(response.json()).resolves.toEqual({
      ok: false,
      error: es.Portal.upload.tooMany,
    });
    expect(mocks.getTranslations).not.toHaveBeenCalled();
    expect(mocks.getAssessmentSettings).not.toHaveBeenCalled();
    expect(request.bodyUsed).toBe(false);
  });

  it("enforces the configured upload limit and returns Retry-After", async () => {
    mocks.rateLimitWithRetryAfter
      .mockReturnValueOnce({ allowed: true, retryAfterSeconds: 60 })
      .mockReturnValueOnce({ allowed: false, retryAfterSeconds: 17 });
    const request = uploadRequest();

    const response = await invokeUpload(request);

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("17");
    expect(mocks.rateLimitWithRetryAfter).toHaveBeenNthCalledWith(
      1,
      "upload-precheck",
      CLIENT_IP,
      10,
    );
    expect(mocks.rateLimitWithRetryAfter).toHaveBeenNthCalledWith(
      2,
      "upload",
      CLIENT_IP,
      10,
    );
    expect(mocks.authorizePortalAccess).not.toHaveBeenCalled();
    expect(request.bodyUsed).toBe(false);
  });

  it("rate-limits uploads per assessment after authorizing the portal token", async () => {
    mocks.rateLimitWithRetryAfter
      .mockReturnValueOnce({ allowed: true, retryAfterSeconds: 60 })
      .mockReturnValueOnce({ allowed: true, retryAfterSeconds: 60 })
      .mockReturnValueOnce({ allowed: false, retryAfterSeconds: 23 });
    const request = uploadRequest();

    const response = await invokeUpload(request);

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("23");
    await expect(response.json()).resolves.toEqual({
      ok: false,
      error: "tooMany",
    });
    expect(mocks.rateLimitWithRetryAfter).toHaveBeenNthCalledWith(
      1,
      "upload-precheck",
      CLIENT_IP,
      10,
    );
    expect(mocks.rateLimitWithRetryAfter).toHaveBeenNthCalledWith(
      2,
      "upload",
      CLIENT_IP,
      10,
    );
    expect(mocks.rateLimitWithRetryAfter).toHaveBeenNthCalledWith(
      3,
      "upload-assessment",
      ASSESSMENT.id,
      10,
    );
    expect(mocks.getFileSettings).not.toHaveBeenCalled();
    expect(request.bodyUsed).toBe(false);
  });

  it("rejects invalid, expired, or locked links before reading the body", async () => {
    const invalidRequest = uploadRequest();
    mocks.authorizePortalAccess.mockResolvedValueOnce({ ok: false });
    const invalidResponse = await invokeUpload(invalidRequest);
    expect(invalidResponse.status).toBe(404);
    await expect(invalidResponse.json()).resolves.toEqual({
      ok: false,
      error: "linkInvalid",
    });
    expect(invalidRequest.bodyUsed).toBe(false);
    expect(mocks.getFileSettings).not.toHaveBeenCalled();

    const lockedRequest = uploadRequest();
    mocks.isPortalEditable.mockReturnValueOnce(false);
    const lockedResponse = await invokeUpload(lockedRequest);
    expect(lockedResponse.status).toBe(404);
    await expect(lockedResponse.json()).resolves.toEqual({
      ok: false,
      error: "linkInvalid",
    });
    expect(lockedRequest.bodyUsed).toBe(false);
  });

  it("rejects a declared oversized body without reading or parsing it", async () => {
    const request = new Request(PORTAL_URL, {
      method: "POST",
      headers: {
        "content-type": "multipart/form-data; boundary=test",
        "content-length": String(10 * 1024 * 1024),
      },
      body: new Uint8Array(16),
    });

    const response = await invokeUpload(request);

    expect(response.status).toBe(413);
    await expect(response.json()).resolves.toEqual({
      ok: false,
      error: "tooLarge",
    });
    expect(request.bodyUsed).toBe(false);
    expect(mocks.getAssessmentQuestion).not.toHaveBeenCalled();
    expect(mocks.storageSave).not.toHaveBeenCalled();
  });

  it("cancels a streamed body that exceeds the bound", async () => {
    const maxBodyBytes = 6 * 1024 * 1024;
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(maxBodyBytes));
        controller.enqueue(new Uint8Array(1));
      },
      cancel() {
        cancelled = true;
      },
    });
    const request = new Request(PORTAL_URL, {
      method: "POST",
      headers: { "content-type": "multipart/form-data; boundary=test" },
      body: stream,
      duplex: "half",
    } as RequestInit & { duplex: "half" });

    const response = await invokeUpload(request);

    expect(response.status).toBe(413);
    await expect(response.json()).resolves.toEqual({
      ok: false,
      error: "tooLarge",
    });
    expect(cancelled).toBe(true);
    expect(mocks.storageSave).not.toHaveBeenCalled();
  });

  it("rejects empty or malformed multipart bodies as missing files", async () => {
    const empty = new Request(PORTAL_URL, { method: "POST" });
    const emptyResponse = await invokeUpload(empty);
    expect(emptyResponse.status).toBe(400);
    await expect(emptyResponse.json()).resolves.toEqual({
      ok: false,
      error: "noFile",
    });

    const malformed = new Request(PORTAL_URL, {
      method: "POST",
      headers: { "content-type": "multipart/form-data; boundary=broken" },
      body: "not-multipart",
    });
    const malformedResponse = await invokeUpload(malformed);
    expect(malformedResponse.status).toBe(400);
    await expect(malformedResponse.json()).resolves.toEqual({
      ok: false,
      error: "noFile",
    });
  });

  it("stores valid evidence under the managed prefix and returns private JSON", async () => {
    const response = await invokeUpload(uploadRequest());

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("vary")).toContain("Authorization, Cookie");
    await expect(response.json()).resolves.toEqual({
      ok: true,
      evidence: {
        id: "evidence-1",
        fileName: "Evidence Report.pdf",
        assessmentQuestionId: "question-1",
      },
      fileNames: ["Evidence Report.pdf"],
    });
    expect(mocks.storageSave).toHaveBeenCalledTimes(1);
    const [storageKey, buffer] = mocks.storageSave.mock.calls[0]!;
    expect(storageKey).toMatch(
      /^mitch-risk\/assessment-1\/[0-9a-f]{16}-Evidence_Report\.pdf$/,
    );
    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(buffer.subarray(0, 5).toString()).toBe("%PDF-");
    expect(mocks.appendPortalEvidence).toHaveBeenCalledWith({
      token: "portal-token",
      assessmentQuestionId: "question-1",
      fileName: "Evidence Report.pdf",
      storageKey,
      mimeType: "application/pdf",
      sizeBytes: PDF_BYTES.length,
    });
  });

  it("accepts uploads above the non-portal body cap up to maxUploadMb", async () => {
    mocks.getFileSettings.mockResolvedValueOnce({
      maxUploadMb: 30,
      allowedExtensions: ["pdf"],
    });
    const contents = Buffer.alloc(26 * 1024 * 1024, 0x20);
    contents.write("%PDF-1.4\n", 0, "utf8");
    const request = uploadRequest({
      file: new File([new Uint8Array(contents)], "large-policy.pdf", {
        type: "application/pdf",
      }),
    });

    const response = await invokeUpload(request);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ ok: true });
    expect(mocks.storageSave).toHaveBeenCalledTimes(1);
  });

  it("rejects missing files and mismatched or non-upload questions", async () => {
    const missingFile = await invokeUpload(uploadRequest({ file: null }));
    expect(missingFile.status).toBe(400);
    await expect(missingFile.json()).resolves.toEqual({
      ok: false,
      error: "noFile",
    });

    mocks.getAssessmentQuestion.mockResolvedValueOnce({
      id: "question-1",
      assessmentId: "other-assessment",
      type: "FILE_UPLOAD",
    });
    const wrongAssessment = await invokeUpload(uploadRequest());
    expect(wrongAssessment.status).toBe(400);
    await expect(wrongAssessment.json()).resolves.toEqual({
      ok: false,
      error: "invalidQuestion",
    });

    mocks.getAssessmentQuestion.mockResolvedValueOnce({
      id: "question-1",
      assessmentId: ASSESSMENT.id,
      type: "FREE_TEXT",
    });
    const wrongType = await invokeUpload(uploadRequest());
    expect(wrongType.status).toBe(400);
    await expect(wrongType.json()).resolves.toEqual({
      ok: false,
      error: "invalidQuestion",
    });
    expect(mocks.storageSave).not.toHaveBeenCalled();
  });

  it("rejects uploads to conditionally hidden file questions before storing", async () => {
    mocks.getAssessmentVisibilityContext.mockResolvedValueOnce({
      questions: [
        { id: "controller", conditionalLogic: null },
        {
          id: "question-1",
          conditionalLogic: {
            match: "all",
            rules: [
              { questionId: "controller", operator: "equals", value: "YES" },
            ],
          },
        },
      ],
      responses: [
        {
          assessmentQuestionId: "controller",
          value: "NO",
          isNotApplicable: false,
        },
      ],
    });

    const response = await invokeUpload(uploadRequest());

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      ok: false,
      error: "invalidQuestion",
    });
    expect(mocks.storageSave).not.toHaveBeenCalled();
    expect(mocks.appendPortalEvidence).not.toHaveBeenCalled();
  });

  it("enforces size, extension, dangerous MIME, and magic-byte checks", async () => {
    const largeFile = new File([new Uint8Array(1024 * 1024 + 1)], "large.pdf", {
      type: "application/pdf",
    });
    const largeResponse = await invokeUpload(
      uploadRequest({ file: largeFile }),
    );
    expect(largeResponse.status).toBe(413);
    await expect(largeResponse.json()).resolves.toEqual({
      ok: false,
      error: "tooLarge",
    });

    const badExtensionResponse = await invokeUpload(
      uploadRequest({
        file: new File([new Uint8Array(PDF_BYTES)], "script.exe", {
          type: "application/octet-stream",
        }),
      }),
    );
    expect(badExtensionResponse.status).toBe(400);
    await expect(badExtensionResponse.json()).resolves.toEqual({
      ok: false,
      error: "badType",
    });

    const dangerousMimeResponse = await invokeUpload(
      uploadRequest({
        file: new File([new Uint8Array(PDF_BYTES)], "page.pdf", {
          type: "text/html",
        }),
      }),
    );
    expect(dangerousMimeResponse.status).toBe(400);
    await expect(dangerousMimeResponse.json()).resolves.toEqual({
      ok: false,
      error: "dangerousType",
    });

    const fakePdfResponse = await invokeUpload(
      uploadRequest({
        file: new File([new Uint8Array(Buffer.from("not a pdf"))], "fake.pdf", {
          type: "application/pdf",
        }),
      }),
    );
    expect(fakePdfResponse.status).toBe(400);
    await expect(fakePdfResponse.json()).resolves.toEqual({
      ok: false,
      error: "mismatch",
    });
    expect(mocks.storageSave).not.toHaveBeenCalled();
    expect(mocks.appendPortalEvidence).not.toHaveBeenCalled();
  });

  it("returns a storage error without recording evidence", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    mocks.storageSave.mockRejectedValueOnce(new Error("disk full"));

    try {
      const response = await invokeUpload(uploadRequest());
      expect(response.status).toBe(500);
      await expect(response.json()).resolves.toEqual({
        ok: false,
        error: "failed",
      });
      expect(mocks.appendPortalEvidence).not.toHaveBeenCalled();
      expect(consoleError).toHaveBeenCalled();
    } finally {
      consoleError.mockRestore();
    }
  });

  it("removes stored files when recording evidence throws", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    mocks.appendPortalEvidence.mockRejectedValueOnce(new Error("db down"));

    try {
      const response = await invokeUpload(uploadRequest());
      expect(response.status).toBe(500);
      await expect(response.json()).resolves.toEqual({
        ok: false,
        error: "failed",
      });
      const storedKey = mocks.storageSave.mock.calls[0]![0] as string;
      expect(mocks.storageDelete).toHaveBeenCalledWith(storedKey);
      expect(consoleError).toHaveBeenCalled();
    } finally {
      consoleError.mockRestore();
    }
  });

  it.each([
    ["tooMany", "tooManyFiles", 409],
    ["notFound", "invalidQuestion", 400],
    ["locked", "linkInvalid", 404],
    ["error", "failed", 500],
  ] as const)(
    "removes stored files and maps %s evidence rejection",
    async (reason, errorKey, expectedStatus) => {
      mocks.appendPortalEvidence.mockResolvedValueOnce({ ok: false, reason });

      const response = await invokeUpload(uploadRequest());

      expect(response.status).toBe(expectedStatus);
      await expect(response.json()).resolves.toEqual({
        ok: false,
        error: errorKey,
      });
      const storedKey = mocks.storageSave.mock.calls[0]![0] as string;
      expect(mocks.storageDelete).toHaveBeenCalledWith(storedKey);
    },
  );
});
