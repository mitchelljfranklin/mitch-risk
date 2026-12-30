import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  headers: vi.fn(),
  getClientIp: vi.fn(),
  getAssessmentSettings: vi.fn(),
  rateLimit: vi.fn(),
  authorizePortalAccess: vi.fn(),
  saveResponses: vi.fn(),
  submitAssessment: vi.fn(),
  removePortalEvidence: vi.fn(),
  getAssessmentQuestion: vi.fn(),
  appendPortalEvidence: vi.fn(),
  isPortalEditable: vi.fn(),
  addComment: vi.fn(),
  getFileSettings: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: mocks.headers }));
vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));
vi.mock("@/lib/client-ip", () => ({ getClientIp: mocks.getClientIp }));
vi.mock("@/lib/settings", () => ({
  getAssessmentSettings: mocks.getAssessmentSettings,
  getFileSettings: mocks.getFileSettings,
}));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: mocks.rateLimit }));
vi.mock("@/lib/portal-access", () => ({
  authorizePortalAccess: mocks.authorizePortalAccess,
}));
vi.mock("@/lib/db/assessments", () => ({
  appendPortalEvidence: mocks.appendPortalEvidence,
  getAssessmentQuestion: mocks.getAssessmentQuestion,
  isPortalEditable: mocks.isPortalEditable,
  removePortalEvidence: mocks.removePortalEvidence,
  saveResponses: mocks.saveResponses,
  submitAssessment: mocks.submitAssessment,
}));
vi.mock("@/lib/db/collaboration", () => ({ addComment: mocks.addComment }));
vi.mock("@/lib/db/audit", () => ({
  logAudit: vi.fn(),
  AUDIT_ACTIONS: { SUBMIT_ASSESSMENT: "SUBMIT_ASSESSMENT" },
}));
vi.mock("@/lib/email/mailer", () => ({ sendEmail: vi.fn() }));
vi.mock("@/lib/env", () => ({ env: { APP_URL: "http://localhost:3000" } }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/webhooks", () => ({ dispatchWebhook: vi.fn() }));
vi.mock("@/lib/storage", () => ({ storage: {} }));

import {
  removePortalEvidenceAction,
  saveProgressAction,
  submitPortalAction,
  vendorAddCommentAction,
} from "@/lib/actions/portal";

const CLIENT_IP = "203.0.113.10";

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
  mocks.rateLimit.mockReturnValue(false);
});

describe("portal action pre-auth IP rate limits", () => {
  it("stops save before any portal token lookup", async () => {
    await expect(saveProgressAction("unknown-token", [], 1)).resolves.toEqual({
      ok: false,
      reason: "rateLimited",
    });
    expect(mocks.rateLimit).toHaveBeenCalledWith("autosave-ip", CLIENT_IP, 60);
    expect(mocks.authorizePortalAccess).not.toHaveBeenCalled();
    expect(mocks.saveResponses).not.toHaveBeenCalled();
  });

  it("stops submit before any portal token lookup", async () => {
    await expect(submitPortalAction("unknown-token")).resolves.toEqual({
      ok: false,
      missing: -1,
      missingQuestionIds: [],
      reason: "rateLimited",
    });
    expect(mocks.rateLimit).toHaveBeenCalledWith(
      "portal-submit-ip",
      CLIENT_IP,
      50,
    );
    expect(mocks.authorizePortalAccess).not.toHaveBeenCalled();
    expect(mocks.submitAssessment).not.toHaveBeenCalled();
  });

  it("stops comments before any portal token lookup", async () => {
    await expect(
      vendorAddCommentAction("unknown-token", "question-1", "hello"),
    ).resolves.toEqual({ ok: false });
    expect(mocks.rateLimit).toHaveBeenCalledWith(
      "portal-comment-ip",
      CLIENT_IP,
      100,
    );
    expect(mocks.authorizePortalAccess).not.toHaveBeenCalled();
    expect(mocks.addComment).not.toHaveBeenCalled();
  });

  it("stops evidence removal before any portal token lookup", async () => {
    await expect(
      removePortalEvidenceAction("evidence-1", "unknown-token"),
    ).resolves.toEqual({ ok: false });
    expect(mocks.rateLimit).toHaveBeenCalledWith(
      "portal-remove-evidence-ip",
      CLIENT_IP,
      100,
    );
    expect(mocks.authorizePortalAccess).not.toHaveBeenCalled();
    expect(mocks.removePortalEvidence).not.toHaveBeenCalled();
  });
});
