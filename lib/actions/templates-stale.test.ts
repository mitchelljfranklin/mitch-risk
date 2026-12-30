import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getTemplateStatus: vi.fn(),
  getTemplateMetadata: vi.fn(),
  updateTemplate: vi.fn(),
  addQuestion: vi.fn(),
  addSection: vi.fn(),
  getSectionForTemplate: vi.fn(),
  listTemplateQuestions: vi.fn(),
  countExistingControls: vi.fn(),
  unpublishTemplate: vi.fn(),
  createTemplate: vi.fn(),
  getCurrentUser: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn(),
  getTranslations: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  requirePermission: vi.fn(async () => ({ id: "user-1" })),
  getCurrentUser: mocks.getCurrentUser,
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next-intl/server", () => ({
  getTranslations: mocks.getTranslations,
}));
vi.mock("@/lib/db/audit", () => ({
  logAudit: mocks.logAudit,
  AUDIT_ACTIONS: {
    UPDATE_TEMPLATE: "UPDATE_TEMPLATE",
    UNPUBLISH_TEMPLATE: "UNPUBLISH_TEMPLATE",
    DELETE_TEMPLATE: "DELETE_TEMPLATE",
    PUBLISH_TEMPLATE: "PUBLISH_TEMPLATE",
  },
}));
vi.mock("@/lib/db/templates", () => {
  class TemplateUnavailableError extends Error {}
  class TemplateConditionalLogicError extends Error {}
  return {
    TemplateUnavailableError,
    TemplateConditionalLogicError,
    getTemplateStatus: mocks.getTemplateStatus,
    getTemplateMetadata: mocks.getTemplateMetadata,
    updateTemplate: mocks.updateTemplate,
    addQuestion: mocks.addQuestion,
    addSection: mocks.addSection,
    getSectionForTemplate: mocks.getSectionForTemplate,
    listTemplateQuestions: mocks.listTemplateQuestions,
    countExistingControls: mocks.countExistingControls,
    unpublishTemplate: mocks.unpublishTemplate,
    countTemplateQuestions: vi.fn(),
    createNewVersion: vi.fn(),
    createTemplate: mocks.createTemplate,
    deleteQuestion: vi.fn(),
    deleteSection: vi.fn(),
    deleteTemplate: vi.fn(),
    duplicateTemplate: vi.fn(),
    getQuestionForTemplate: vi.fn(),
    importTemplateFromJson: vi.fn(),
    moveQuestion: vi.fn(),
    moveSection: vi.fn(),
    publishTemplate: vi.fn(),
    updateQuestion: vi.fn(),
    updateSection: vi.fn(),
  };
});

import { TemplateUnavailableError } from "@/lib/db/templates";
import {
  addSectionAction,
  createTemplateAction,
  saveQuestionAction,
  unpublishTemplateAction,
  updateTemplateAction,
} from "@/lib/actions/templates";

function formDataWith(fields: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    formData.set(key, value);
  }
  return formData;
}

describe("template action stale/deleted races", () => {
  beforeEach(() => {
    for (const mock of Object.values(mocks)) {
      mock.mockReset();
    }
    mocks.getTranslations.mockResolvedValue((key: string) => key);
    mocks.getTemplateStatus.mockResolvedValue({
      name: "Draft",
      status: "DRAFT",
    });
    mocks.getTemplateMetadata.mockResolvedValue({
      name: "Draft",
      description: null,
    });
    mocks.getSectionForTemplate.mockResolvedValue({ id: "section-1" });
    mocks.getCurrentUser.mockResolvedValue({
      id: "user-1",
      permissions: ["templates:create", "templates:view"],
    });
    mocks.logAudit.mockResolvedValue({ id: "audit-1" });
  });

  it("returns a success state instead of redirecting create-only users to the builder", async () => {
    mocks.getCurrentUser.mockResolvedValueOnce({
      id: "user-1",
      permissions: ["templates:create"],
    });
    mocks.createTemplate.mockResolvedValueOnce({ id: "template-new" });

    await expect(
      createTemplateAction(
        undefined,
        formDataWith({ name: "New template", description: "" }),
      ),
    ).resolves.toEqual({ ok: true, message: "created" });
    expect(mocks.createTemplate).toHaveBeenCalledWith({
      name: "New template",
      description: "",
    });
  });

  it("returns invalidInput when a template disappears before update commits", async () => {
    mocks.updateTemplate.mockRejectedValueOnce(new TemplateUnavailableError());

    await expect(
      updateTemplateAction(
        undefined,
        formDataWith({
          templateId: "template-1",
          name: "Updated",
          description: "",
        }),
      ),
    ).resolves.toEqual({ ok: false, message: "invalidInput" });
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it("returns invalidInput when a question mutation loses the draft lock", async () => {
    mocks.addQuestion.mockRejectedValueOnce(new TemplateUnavailableError());

    await expect(
      saveQuestionAction(
        undefined,
        formDataWith({
          templateId: "template-1",
          sectionId: "section-1",
          text: "Question",
          type: "FREE_TEXT",
          riskWeight: "MEDIUM",
        }),
      ),
    ).resolves.toEqual({ error: "invalidInput" });
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it("ignores a section add that races with deletion or publication", async () => {
    mocks.addSection.mockRejectedValueOnce(new TemplateUnavailableError());
    await expect(
      addSectionAction(
        formDataWith({ templateId: "template-1", title: "New section" }),
      ),
    ).resolves.toBeUndefined();
    expect(mocks.logAudit).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("ignores missing or unavailable templates on unpublish without audit", async () => {
    mocks.unpublishTemplate.mockResolvedValueOnce(null);
    await expect(
      unpublishTemplateAction(formDataWith({ templateId: "missing" })),
    ).resolves.toBeUndefined();

    mocks.unpublishTemplate.mockRejectedValueOnce(
      new TemplateUnavailableError(),
    );
    await expect(
      unpublishTemplateAction(formDataWith({ templateId: "template-1" })),
    ).resolves.toBeUndefined();

    expect(mocks.logAudit).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("returns success when post-update audit logging fails", async () => {
    mocks.updateTemplate.mockResolvedValueOnce(undefined);
    mocks.logAudit.mockRejectedValueOnce(new Error("audit down"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const result = await updateTemplateAction(
        undefined,
        formDataWith({
          templateId: "template-1",
          name: "Updated",
          description: "",
        }),
      );

      expect(result).toEqual({ ok: true, message: "" });
      expect(mocks.updateTemplate).toHaveBeenCalledWith("template-1", {
        name: "Updated",
        description: "",
      });
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});
