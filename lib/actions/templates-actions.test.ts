import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  redirect: vi.fn(),
  revalidatePath: vi.fn(),
  requirePermission: vi.fn(),
  getCurrentUser: vi.fn(),
  logAudit: vi.fn(),
  addSection: vi.fn(),
  createNewVersion: vi.fn(),
  createTemplate: vi.fn(),
  duplicateTemplate: vi.fn(),
  getQuestionForTemplate: vi.fn(),
  getSectionForTemplate: vi.fn(),
  getTemplateMetadata: vi.fn(),
  getTemplateStatus: vi.fn(),
  moveQuestion: vi.fn(),
  publishTemplate: vi.fn(),
  unpublishTemplate: vi.fn(),
  updateTemplate: vi.fn(),
  addQuestion: vi.fn(),
  updateQuestion: vi.fn(),
  moveSection: vi.fn(),
  updateSection: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));
vi.mock("@/lib/auth", () => ({
  requirePermission: mocks.requirePermission,
  getCurrentUser: mocks.getCurrentUser,
}));
vi.mock("@/lib/db/audit", () => ({
  logAudit: mocks.logAudit,
  AUDIT_ACTIONS: {
    CREATE_TEMPLATE: "CREATE_TEMPLATE",
    CREATE_TEMPLATE_VERSION: "CREATE_TEMPLATE_VERSION",
    DELETE_TEMPLATE: "DELETE_TEMPLATE",
    DUPLICATE_TEMPLATE: "DUPLICATE_TEMPLATE",
    PUBLISH_TEMPLATE: "PUBLISH_TEMPLATE",
    UNPUBLISH_TEMPLATE: "UNPUBLISH_TEMPLATE",
    UPDATE_TEMPLATE: "UPDATE_TEMPLATE",
  },
}));
vi.mock("@/lib/db/templates", () => {
  class TemplateUnavailableError extends Error {}
  class TemplateConditionalLogicError extends Error {}
  return {
    TemplateUnavailableError,
    TemplateConditionalLogicError,
    addQuestion: mocks.addQuestion,
    addSection: mocks.addSection,
    countExistingControls: vi.fn(),
    createNewVersion: mocks.createNewVersion,
    createTemplate: mocks.createTemplate,
    deleteQuestion: vi.fn(),
    deleteSection: vi.fn(),
    deleteTemplate: vi.fn(),
    duplicateTemplate: mocks.duplicateTemplate,
    getQuestionForTemplate: mocks.getQuestionForTemplate,
    getSectionForTemplate: mocks.getSectionForTemplate,
    getTemplateMetadata: mocks.getTemplateMetadata,
    getTemplateStatus: mocks.getTemplateStatus,
    importTemplateFromJson: vi.fn(),
    moveQuestion: mocks.moveQuestion,
    moveSection: mocks.moveSection,
    publishTemplate: mocks.publishTemplate,
    unpublishTemplate: mocks.unpublishTemplate,
    updateQuestion: mocks.updateQuestion,
    updateTemplate: mocks.updateTemplate,
    updateSection: mocks.updateSection,
  };
});

import {
  addSectionAction,
  createNewVersionAction,
  createTemplateAction,
  duplicateTemplateAction,
  moveQuestionAction,
  publishTemplateAction,
  unpublishTemplateAction,
} from "@/lib/actions/templates";
import { PERMISSIONS } from "@/lib/permissions";

function formDataWith(fields: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    formData.set(key, value);
  }
  return formData;
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) {
    mock.mockReset();
  }
  mocks.requirePermission.mockResolvedValue({
    id: "user-1",
    permissions: [PERMISSIONS.TEMPLATES_VIEW, PERMISSIONS.TEMPLATES_EDIT],
  });
  mocks.getCurrentUser.mockResolvedValue({
    id: "user-1",
    permissions: [PERMISSIONS.TEMPLATES_VIEW, PERMISSIONS.TEMPLATES_EDIT],
  });
  mocks.logAudit.mockResolvedValue(undefined);
  mocks.getTemplateStatus.mockResolvedValue({
    name: "Draft template",
    status: "DRAFT",
  });
  mocks.getTemplateMetadata.mockResolvedValue({
    name: "Draft template",
    description: "",
  });
  mocks.getSectionForTemplate.mockResolvedValue({ id: "section-1" });
  mocks.getQuestionForTemplate.mockResolvedValue({ id: "question-1" });
  mocks.redirect.mockImplementation((url: string): never => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  });
});

describe("template create/duplicate/version wrappers", () => {
  it("creates a template, audits it, and redirects to the builder", async () => {
    mocks.createTemplate.mockResolvedValueOnce({ id: "template-new" });

    await expect(
      createTemplateAction(
        undefined,
        formDataWith({ name: "  New Template  ", description: "  Desc  " }),
      ),
    ).rejects.toThrow("NEXT_REDIRECT:/templates/template-new");

    expect(mocks.requirePermission).toHaveBeenCalledWith(
      PERMISSIONS.TEMPLATES_CREATE,
    );
    expect(mocks.createTemplate).toHaveBeenCalledWith({
      name: "New Template",
      description: "Desc",
    });
    expect(mocks.logAudit).toHaveBeenCalledWith(
      "user-1",
      "CREATE_TEMPLATE",
      "Template",
      "template-new",
    );
    expect(mocks.redirect).toHaveBeenCalledWith("/templates/template-new");
  });

  it("rejects invalid template input before creating", async () => {
    await expect(
      createTemplateAction(
        undefined,
        formDataWith({ name: " ", description: "" }),
      ),
    ).resolves.toEqual({ error: "nameRequired" });
    expect(mocks.createTemplate).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("duplicates a template, audits the source link, and redirects", async () => {
    mocks.duplicateTemplate.mockResolvedValueOnce("template-copy");

    await expect(
      duplicateTemplateAction(formDataWith({ templateId: "template-1" })),
    ).rejects.toThrow("NEXT_REDIRECT:/templates/template-copy");

    expect(mocks.requirePermission).toHaveBeenCalledWith(
      PERMISSIONS.TEMPLATES_CREATE,
    );
    expect(mocks.duplicateTemplate).toHaveBeenCalledWith("template-1");
    expect(mocks.logAudit).toHaveBeenCalledWith(
      "user-1",
      "DUPLICATE_TEMPLATE",
      "Template",
      "template-copy",
      { sourceTemplateId: "template-1" },
    );
    expect(mocks.redirect).toHaveBeenCalledWith("/templates/template-copy");
  });

  it("creates a new template version and redirects to it", async () => {
    mocks.createNewVersion.mockResolvedValueOnce("template-v2");

    await expect(
      createNewVersionAction(formDataWith({ templateId: "template-1" })),
    ).rejects.toThrow("NEXT_REDIRECT:/templates/template-v2");

    expect(mocks.requirePermission).toHaveBeenCalledWith(
      PERMISSIONS.TEMPLATES_CREATE,
    );
    expect(mocks.createNewVersion).toHaveBeenCalledWith("template-1");
    expect(mocks.logAudit).toHaveBeenCalledWith(
      "user-1",
      "CREATE_TEMPLATE_VERSION",
      "Template",
      "template-v2",
    );
    expect(mocks.redirect).toHaveBeenCalledWith("/templates/template-v2");
  });
});

describe("template section/question wrappers", () => {
  it("adds a section to a draft template with audit and revalidation", async () => {
    mocks.addSection.mockResolvedValueOnce({ id: "section-new" });

    await addSectionAction(
      formDataWith({ templateId: "template-1", title: "  New Section  " }),
    );

    expect(mocks.requirePermission).toHaveBeenCalledWith(
      PERMISSIONS.TEMPLATES_EDIT,
    );
    expect(mocks.addSection).toHaveBeenCalledWith("template-1", "New Section");
    expect(mocks.logAudit).toHaveBeenCalledWith(
      "user-1",
      "UPDATE_TEMPLATE",
      "Template",
      "template-1",
      {
        change: "add_section",
        sectionId: "section-new",
        title: "New Section",
      },
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/templates/template-1");
  });

  it("skips adding sections to published templates", async () => {
    mocks.getTemplateStatus.mockResolvedValueOnce({
      name: "Live",
      status: "PUBLISHED",
    });

    await expect(
      addSectionAction(
        formDataWith({ templateId: "template-live", title: "Blocked" }),
      ),
    ).resolves.toBeUndefined();
    expect(mocks.addSection).not.toHaveBeenCalled();
    expect(mocks.logAudit).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("moves a question within its template and audits the direction", async () => {
    await expect(
      moveQuestionAction(
        formDataWith({
          templateId: "template-1",
          questionId: "question-1",
          direction: "up",
        }),
      ),
    ).resolves.toBeUndefined();

    expect(mocks.requirePermission).toHaveBeenCalledWith(
      PERMISSIONS.TEMPLATES_EDIT,
    );
    expect(mocks.getQuestionForTemplate).toHaveBeenCalledWith(
      "template-1",
      "question-1",
    );
    expect(mocks.moveQuestion).toHaveBeenCalledWith("question-1", "up");
    expect(mocks.logAudit).toHaveBeenCalledWith(
      "user-1",
      "UPDATE_TEMPLATE",
      "Template",
      "template-1",
      {
        change: "move_question",
        questionId: "question-1",
        direction: "up",
      },
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/templates/template-1");
  });

  it("does not move questions that belong to another template", async () => {
    mocks.getQuestionForTemplate.mockResolvedValueOnce(null);

    await expect(
      moveQuestionAction(
        formDataWith({
          templateId: "template-1",
          questionId: "foreign-question",
          direction: "down",
        }),
      ),
    ).resolves.toBeUndefined();
    expect(mocks.moveQuestion).not.toHaveBeenCalled();
    expect(mocks.logAudit).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("template publish/unpublish wrappers", () => {
  it("publishes, audits, and revalidates", async () => {
    mocks.publishTemplate.mockResolvedValueOnce(true);

    await expect(
      publishTemplateAction(formDataWith({ templateId: "template-1" })),
    ).resolves.toBeUndefined();

    expect(mocks.requirePermission).toHaveBeenCalledWith(
      PERMISSIONS.TEMPLATES_EDIT,
    );
    expect(mocks.publishTemplate).toHaveBeenCalledWith("template-1");
    expect(mocks.logAudit).toHaveBeenCalledWith(
      "user-1",
      "PUBLISH_TEMPLATE",
      "Template",
      "template-1",
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/templates/template-1");
  });

  it("skips publish audit when the template is no longer publishable", async () => {
    mocks.publishTemplate.mockResolvedValueOnce(false);

    await publishTemplateAction(formDataWith({ templateId: "template-1" }));

    expect(mocks.logAudit).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/templates/template-1");
  });

  it("unpublishes, audits, and revalidates", async () => {
    mocks.unpublishTemplate.mockResolvedValueOnce(true);

    await expect(
      unpublishTemplateAction(formDataWith({ templateId: "template-1" })),
    ).resolves.toBeUndefined();

    expect(mocks.requirePermission).toHaveBeenCalledWith(
      PERMISSIONS.TEMPLATES_EDIT,
    );
    expect(mocks.unpublishTemplate).toHaveBeenCalledWith("template-1");
    expect(mocks.logAudit).toHaveBeenCalledWith(
      "user-1",
      "UNPUBLISH_TEMPLATE",
      "Template",
      "template-1",
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/templates/template-1");
  });
});
