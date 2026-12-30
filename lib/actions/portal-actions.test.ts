import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  headers: vi.fn(),
  getClientIp: vi.fn(),
  getAssessmentSettings: vi.fn(),
  rateLimit: vi.fn(),
  authorizePortalAccess: vi.fn(),
  isPortalEditable: vi.fn(),
  getAssessmentQuestion: vi.fn(),
  removePortalEvidence: vi.fn(),
  addComment: vi.fn(),
  storageDelete: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: mocks.headers }));
vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));
vi.mock("@/lib/client-ip", () => ({ getClientIp: mocks.getClientIp }));
vi.mock("@/lib/settings", () => ({
  getAssessmentSettings: mocks.getAssessmentSettings,
}));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: mocks.rateLimit }));
vi.mock("@/lib/portal-access", () => ({
  authorizePortalAccess: mocks.authorizePortalAccess,
}));
vi.mock("@/lib/db/assessments", () => ({
  getAssessmentForSubmissionNotification: vi.fn(),
  getAssessmentQuestion: mocks.getAssessmentQuestion,
  isPortalEditable: mocks.isPortalEditable,
  removePortalEvidence: mocks.removePortalEvidence,
  saveResponses: vi.fn(),
  submitAssessment: vi.fn(),
}));
vi.mock("@/lib/db/collaboration", () => ({
  addComment: mocks.addComment,
}));
vi.mock("@/lib/db/audit", () => ({
  AUDIT_ACTIONS: { SUBMIT_ASSESSMENT: "SUBMIT_ASSESSMENT" },
}));
vi.mock("@/lib/email/mailer", () => ({ sendEmail: vi.fn() }));
vi.mock("@/lib/env", () => ({ env: { APP_URL: "http://localhost:3000" } }));
vi.mock("@/lib/webhooks", () => ({ dispatchWebhook: vi.fn() }));
vi.mock("@/lib/storage", () => ({
  storage: {
    delete: mocks.storageDelete,
  },
}));

import {
  removePortalEvidenceAction,
  vendorAddCommentAction,
} from "@/lib/actions/portal";

const CLIENT_IP = "203.0.113.25";
const ASSESSMENT = {
  id: "assessment-1",
  status: "IN_PROGRESS",
  tokenExpiresAt: new Date("2030-01-01T00:00:00.000Z"),
};

beforeEach(() => {
  for (const mock of Object.values(mocks)) {
    mock.mockReset();
  }
  mocks.headers.mockResolvedValue(new Headers());
  mocks.getClientIp.mockReturnValue(CLIENT_IP);
  mocks.getAssessmentSettings.mockResolvedValue({
    portalUploadsPerMin: 10,
    portalSubmitPerMin: 5,
    portalCommentPerMin: 10,
  });
  mocks.rateLimit.mockReturnValue(true);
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
  mocks.storageDelete.mockResolvedValue(undefined);
  mocks.addComment.mockResolvedValue(undefined);
});

describe("vendorAddCommentAction", () => {
  it("rejects empty and overlong comments before rate limiting", async () => {
    await expect(
      vendorAddCommentAction("token", "question-1", "   "),
    ).resolves.toEqual({ ok: false });
    await expect(
      vendorAddCommentAction("token", "question-1", "x".repeat(2001)),
    ).resolves.toEqual({ ok: false });
    expect(mocks.rateLimit).not.toHaveBeenCalled();
    expect(mocks.addComment).not.toHaveBeenCalled();
  });

  it("enforces pre-auth, link, per-assessment, and question checks", async () => {
    mocks.rateLimit.mockReturnValueOnce(false);
    await expect(
      vendorAddCommentAction("token", "question-1", "Comment"),
    ).resolves.toEqual({ ok: false });
    expect(mocks.authorizePortalAccess).not.toHaveBeenCalled();

    mocks.authorizePortalAccess.mockResolvedValueOnce({
      ok: false,
      reason: "notFound",
    });
    await expect(
      vendorAddCommentAction("token", "question-1", "Comment"),
    ).resolves.toEqual({ ok: false });

    mocks.rateLimit.mockReturnValueOnce(true).mockReturnValueOnce(false);
    await expect(
      vendorAddCommentAction("token", "question-1", "Comment"),
    ).resolves.toEqual({ ok: false });
    expect(mocks.getAssessmentQuestion).not.toHaveBeenCalled();

    mocks.getAssessmentQuestion.mockResolvedValueOnce({
      id: "question-1",
      assessmentId: "other-assessment",
      type: "FREE_TEXT",
    });
    await expect(
      vendorAddCommentAction("token", "question-1", "Comment"),
    ).resolves.toEqual({ ok: false });
    expect(mocks.addComment).not.toHaveBeenCalled();
  });

  it("trims and stores a vendor-visible comment scoped to the assessment question", async () => {
    await expect(
      vendorAddCommentAction("token", "question-1", "  Please clarify  "),
    ).resolves.toEqual({ ok: true });

    expect(mocks.rateLimit).toHaveBeenCalledWith(
      "portal-comment-ip",
      CLIENT_IP,
      100,
    );
    expect(mocks.rateLimit).toHaveBeenCalledWith(
      "vendor-comment",
      ASSESSMENT.id,
      10,
    );
    expect(mocks.addComment).toHaveBeenCalledWith({
      assessmentId: ASSESSMENT.id,
      assessmentQuestionId: "question-1",
      authorType: "VENDOR",
      authorName: "Vendor",
      body: "Please clarify",
      visibility: "VENDOR",
    });
  });
});

describe("removePortalEvidenceAction", () => {
  it("enforces pre-auth, link, and per-assessment rate checks", async () => {
    mocks.rateLimit.mockReturnValueOnce(false);
    await expect(
      removePortalEvidenceAction("evidence-1", "token"),
    ).resolves.toEqual({ ok: false });
    expect(mocks.authorizePortalAccess).not.toHaveBeenCalled();

    mocks.authorizePortalAccess.mockResolvedValueOnce({
      ok: false,
      reason: "notFound",
    });
    await expect(
      removePortalEvidenceAction("evidence-1", "token"),
    ).resolves.toEqual({ ok: false });

    mocks.rateLimit.mockReturnValueOnce(true).mockReturnValueOnce(false);
    await expect(
      removePortalEvidenceAction("evidence-1", "token"),
    ).resolves.toEqual({ ok: false });
    expect(mocks.removePortalEvidence).not.toHaveBeenCalled();
  });

  it("maps database removal failures and storage errors", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    try {
      mocks.removePortalEvidence.mockRejectedValueOnce(new Error("db down"));
      await expect(
        removePortalEvidenceAction("evidence-1", "token"),
      ).resolves.toEqual({ ok: false });

      mocks.removePortalEvidence.mockResolvedValueOnce({
        ok: false,
        reason: "notFound",
      });
      await expect(
        removePortalEvidenceAction("evidence-1", "token"),
      ).resolves.toEqual({ ok: false });

      mocks.removePortalEvidence.mockResolvedValueOnce({
        ok: true,
        assessmentQuestionId: "question-1",
        fileNames: ["Report.pdf"],
        storageKey: "mitch-risk/report.pdf",
      });
      mocks.storageDelete.mockRejectedValueOnce(new Error("missing file"));
      await expect(
        removePortalEvidenceAction("evidence-1", "token"),
      ).resolves.toEqual({
        ok: true,
        assessmentQuestionId: "question-1",
        fileNames: ["Report.pdf"],
      });
      expect(mocks.storageDelete).toHaveBeenCalledWith("mitch-risk/report.pdf");
      expect(consoleError).toHaveBeenCalled();
    } finally {
      consoleError.mockRestore();
    }
  });

  it("deletes the storage object and returns updated file names on success", async () => {
    mocks.removePortalEvidence.mockResolvedValueOnce({
      ok: true,
      assessmentQuestionId: "question-1",
      fileNames: ["Remaining.pdf"],
      storageKey: "mitch-risk/removed.pdf",
    });

    await expect(
      removePortalEvidenceAction("evidence-1", "token"),
    ).resolves.toEqual({
      ok: true,
      assessmentQuestionId: "question-1",
      fileNames: ["Remaining.pdf"],
    });
    expect(mocks.removePortalEvidence).toHaveBeenCalledWith({
      token: "token",
      evidenceId: "evidence-1",
    });
    expect(mocks.storageDelete).toHaveBeenCalledWith("mitch-risk/removed.pdf");
  });
});
