"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { requirePermission, getCurrentUser } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import { logAudit, AUDIT_ACTIONS } from "@/lib/db/audit";
import {
  auditChangesMeta,
  auditChangeValues,
  changedAuditFields,
} from "@/lib/audit-changes";
import { getField } from "@/lib/utils";
import {
  addQuestion,
  addSection,
  countExistingControls,
  createNewVersion,
  createTemplate,
  deleteQuestion,
  deleteSection,
  deleteTemplate,
  duplicateTemplate,
  getQuestionForTemplate,
  getSectionForTemplate,
  getTemplateMetadata,
  getTemplateStatus,
  importTemplateFromJson,
  listTemplateQuestions,
  moveQuestion,
  moveSection,
  publishTemplate,
  unpublishTemplate,
  updateQuestion,
  updateSection,
  updateTemplate,
  type TemplateImportJson,
} from "@/lib/db/templates";
import { hasConditionalLogicCycle } from "@/lib/portal";
import {
  questionSchema,
  sectionSchema,
  templateSchema,
  templateValidationErrorKey,
} from "@/lib/schemas/template";

export type FormState = { error: string } | undefined;
export type TemplateDetailsState = { ok: boolean; message: string } | undefined;

async function assertEditable(templateId: string) {
  const template = await getTemplateStatus(templateId);
  if (!template || template.status !== "DRAFT") {
    throw new Error("Only draft templates can be edited.");
  }
}

export async function createTemplateAction(
  previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  await requirePermission(PERMISSIONS.TEMPLATES_CREATE);
  const translations = await getTranslations("Templates.errors");
  const parsed = templateSchema.safeParse({
    name: getField(formData, "name"),
    description: getField(formData, "description"),
  });
  if (!parsed.success) {
    return { error: translations(templateValidationErrorKey(parsed.error)) };
  }
  const template = await createTemplate(parsed.data);
  const user = await getCurrentUser();
  if (user) {
    await logAudit(
      user.id,
      AUDIT_ACTIONS.CREATE_TEMPLATE,
      "Template",
      template.id,
    );
  }
  redirect(`/templates/${template.id}`);
}

export async function updateTemplateAction(
  _previousState: TemplateDetailsState,
  formData: FormData,
): Promise<TemplateDetailsState> {
  await requirePermission(PERMISSIONS.TEMPLATES_EDIT);
  const translations = await getTranslations("Templates.errors");
  const templateId = getField(formData, "templateId");
  await assertEditable(templateId);
  const parsed = templateSchema.safeParse({
    name: getField(formData, "name"),
    description: getField(formData, "description"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: translations(templateValidationErrorKey(parsed.error)),
    };
  }
  const before = await getTemplateMetadata(templateId);
  await updateTemplate(templateId, parsed.data);
  const beforeValues = (before ?? {}) as unknown as Record<string, unknown>;
  const afterValues = parsed.data as unknown as Record<string, unknown>;
  const changes = before
    ? changedAuditFields(beforeValues, afterValues, ["name", "description"])
    : ["name", "description"];
  const meta = auditChangesMeta(
    changes,
    auditChangeValues(beforeValues, afterValues, changes),
  );
  const user = await getCurrentUser();
  if (user && meta) {
    await logAudit(
      user.id,
      AUDIT_ACTIONS.UPDATE_TEMPLATE,
      "Template",
      templateId,
      meta,
    );
  }
  return { ok: true, message: "" };
}

export async function deleteTemplateAction(formData: FormData) {
  await requirePermission(PERMISSIONS.TEMPLATES_DELETE);
  const templateId = getField(formData, "templateId");
  const template = await getTemplateStatus(templateId);
  if (!template) {
    return;
  }
  await deleteTemplate(templateId);
  const user = await getCurrentUser();
  if (user) {
    await logAudit(
      user.id,
      AUDIT_ACTIONS.DELETE_TEMPLATE,
      "Template",
      templateId,
      undefined,
      template?.name ?? templateId,
    );
  }
  redirect("/templates");
}

export async function addSectionAction(formData: FormData) {
  const user = await requirePermission(PERMISSIONS.TEMPLATES_EDIT);
  const templateId = getField(formData, "templateId");
  await assertEditable(templateId);
  const parsed = sectionSchema.safeParse({
    title: getField(formData, "title"),
  });
  if (parsed.success) {
    const section = await addSection(templateId, parsed.data.title);
    await logAudit(
      user.id,
      AUDIT_ACTIONS.UPDATE_TEMPLATE,
      "Template",
      templateId,
      {
        change: "add_section",
        sectionId: section.id,
        title: parsed.data.title,
      },
    );
  }
  revalidatePath(`/templates/${templateId}`);
}

export async function updateSectionAction(formData: FormData) {
  const user = await requirePermission(PERMISSIONS.TEMPLATES_EDIT);
  const templateId = getField(formData, "templateId");
  await assertEditable(templateId);
  const sectionId = getField(formData, "sectionId");
  if (!(await getSectionForTemplate(templateId, sectionId))) {
    return;
  }
  const parsed = sectionSchema.safeParse({
    title: getField(formData, "title"),
  });
  if (parsed.success) {
    await updateSection(sectionId, parsed.data.title);
    await logAudit(
      user.id,
      AUDIT_ACTIONS.UPDATE_TEMPLATE,
      "Template",
      templateId,
      {
        change: "rename_section",
        sectionId,
        title: parsed.data.title,
      },
    );
  }
  revalidatePath(`/templates/${templateId}`);
}

export async function deleteSectionAction(formData: FormData) {
  const user = await requirePermission(PERMISSIONS.TEMPLATES_EDIT);
  const templateId = getField(formData, "templateId");
  await assertEditable(templateId);
  const sectionId = getField(formData, "sectionId");
  if (!(await getSectionForTemplate(templateId, sectionId))) {
    return;
  }
  await deleteSection(sectionId);
  await logAudit(
    user.id,
    AUDIT_ACTIONS.UPDATE_TEMPLATE,
    "Template",
    templateId,
    {
      change: "delete_section",
      sectionId,
    },
  );
  revalidatePath(`/templates/${templateId}`);
}

export async function saveQuestionAction(
  previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requirePermission(PERMISSIONS.TEMPLATES_EDIT);
  const translations = await getTranslations("Templates.errors");
  const templateId = getField(formData, "templateId");
  await assertEditable(templateId);
  const sectionId = getField(formData, "sectionId");
  const questionId = getField(formData, "questionId");

  if (questionId) {
    if (!(await getQuestionForTemplate(templateId, questionId))) {
      return { error: translations("invalidInput") };
    }
  } else if (!(await getSectionForTemplate(templateId, sectionId))) {
    return { error: translations("invalidInput") };
  }

  const options = getField(formData, "options")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const type = getField(formData, "type");

  let expectedAnswer: string | number | string[] = getField(
    formData,
    "expectedAnswer",
  );
  if (
    type === "MULTI_SELECT" ||
    type === "MULTIPLE_CHOICE" ||
    type === "COMBOBOX"
  ) {
    const selected = expectedAnswer
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    if (type === "MULTI_SELECT" || selected.length !== 1) {
      expectedAnswer = selected;
    } else {
      expectedAnswer = selected[0];
    }
  } else if (type === "NUMERIC" || type === "RATING") {
    const numericExpectedAnswer = String(expectedAnswer).trim();
    expectedAnswer =
      numericExpectedAnswer === "" ? "" : Number(numericExpectedAnswer);
  }

  let conditionalLogic: unknown = { match: "all", rules: [] };
  const conditionalRaw = getField(formData, "conditionalLogic");
  if (conditionalRaw) {
    // The rule builder produces a few hundred bytes; a runaway payload here
    // would be stored per-question and shipped to every portal load.
    if (conditionalRaw.length > 10_000) {
      return { error: translations("conditionalTooLarge") };
    }
    try {
      conditionalLogic = JSON.parse(conditionalRaw);
    } catch (error: unknown) {
      console.error(
        "Failed to parse conditional logic:",
        error instanceof Error ? error.message : String(error),
      );
      return { error: translations("conditionalInvalid") };
    }
  }

  const controlIds = [
    ...new Set(
      formData
        .getAll("controlIds")
        .map((value) => String(value).trim())
        .filter(Boolean),
    ),
  ];
  const parsed = questionSchema.safeParse({
    text: getField(formData, "text"),
    helpText: getField(formData, "helpText"),
    type,
    riskWeight: getField(formData, "riskWeight"),
    required: formData.get("required") !== null,
    options,
    expectedAnswer,
    conditionalLogic,
    controlIds,
  });
  if (!parsed.success) {
    return { error: translations(templateValidationErrorKey(parsed.error)) };
  }
  if (
    controlIds.length > 0 &&
    (await countExistingControls(controlIds)) !== controlIds.length
  ) {
    return { error: translations("invalidInput") };
  }

  if (parsed.data.conditionalLogic.rules.length > 0) {
    const templateQuestions = await listTemplateQuestions(templateId);
    const allowedControllerIds = new Set(
      templateQuestions
        .map((question) => question.id)
        .filter((id) => id !== questionId),
    );
    const invalidRule = parsed.data.conditionalLogic.rules.some(
      (rule) => !allowedControllerIds.has(rule.questionId),
    );
    if (invalidRule) {
      return { error: translations("conditionalInvalid") };
    }
    const editedQuestionId = questionId || "__new_question__";
    const questionsWithEdit = templateQuestions.map((question) =>
      question.id === editedQuestionId
        ? { ...question, conditionalLogic: parsed.data.conditionalLogic }
        : question,
    );
    if (
      !questionsWithEdit.some((question) => question.id === editedQuestionId)
    ) {
      questionsWithEdit.push({
        id: editedQuestionId,
        text: parsed.data.text,
        type: parsed.data.type,
        options: parsed.data.options,
        conditionalLogic: parsed.data.conditionalLogic,
      });
    }
    if (hasConditionalLogicCycle(questionsWithEdit)) {
      return { error: translations("conditionalInvalid") };
    }
  }

  if (questionId) {
    await updateQuestion(questionId, parsed.data);
    await logAudit(
      user.id,
      AUDIT_ACTIONS.UPDATE_TEMPLATE,
      "Template",
      templateId,
      {
        change: "update_question",
        questionId,
      },
    );
  } else {
    const question = await addQuestion(sectionId, parsed.data);
    await logAudit(
      user.id,
      AUDIT_ACTIONS.UPDATE_TEMPLATE,
      "Template",
      templateId,
      {
        change: "add_question",
        sectionId,
        questionId: question.id,
      },
    );
  }
  redirect(`/templates/${templateId}`);
}

export async function deleteQuestionAction(formData: FormData) {
  const user = await requirePermission(PERMISSIONS.TEMPLATES_EDIT);
  const templateId = getField(formData, "templateId");
  await assertEditable(templateId);
  const questionId = getField(formData, "questionId");
  if (!(await getQuestionForTemplate(templateId, questionId))) {
    return;
  }
  await deleteQuestion(questionId);
  await logAudit(
    user.id,
    AUDIT_ACTIONS.UPDATE_TEMPLATE,
    "Template",
    templateId,
    {
      change: "delete_question",
      questionId,
    },
  );
  revalidatePath(`/templates/${templateId}`);
}

export async function moveSectionAction(formData: FormData) {
  const user = await requirePermission(PERMISSIONS.TEMPLATES_EDIT);
  const templateId = getField(formData, "templateId");
  await assertEditable(templateId);
  const sectionId = getField(formData, "sectionId");
  if (!(await getSectionForTemplate(templateId, sectionId))) {
    return;
  }
  const direction = getField(formData, "direction") === "up" ? "up" : "down";
  await moveSection(sectionId, direction);
  await logAudit(
    user.id,
    AUDIT_ACTIONS.UPDATE_TEMPLATE,
    "Template",
    templateId,
    {
      change: "move_section",
      sectionId,
      direction,
    },
  );
  revalidatePath(`/templates/${templateId}`);
}

export async function moveQuestionAction(formData: FormData) {
  const user = await requirePermission(PERMISSIONS.TEMPLATES_EDIT);
  const templateId = getField(formData, "templateId");
  await assertEditable(templateId);
  const questionId = getField(formData, "questionId");
  if (!(await getQuestionForTemplate(templateId, questionId))) {
    return;
  }
  const direction = getField(formData, "direction") === "up" ? "up" : "down";
  await moveQuestion(questionId, direction);
  await logAudit(
    user.id,
    AUDIT_ACTIONS.UPDATE_TEMPLATE,
    "Template",
    templateId,
    {
      change: "move_question",
      questionId,
      direction,
    },
  );
  revalidatePath(`/templates/${templateId}`);
}

export async function duplicateTemplateAction(formData: FormData) {
  await requirePermission(PERMISSIONS.TEMPLATES_CREATE);
  const templateId = getField(formData, "templateId");
  const newId = await duplicateTemplate(templateId);
  const user = await getCurrentUser();
  if (user) {
    await logAudit(
      user.id,
      AUDIT_ACTIONS.DUPLICATE_TEMPLATE,
      "Template",
      newId,
      {
        sourceTemplateId: templateId,
      },
    );
  }
  redirect(`/templates/${newId}`);
}

export async function publishTemplateAction(formData: FormData) {
  await requirePermission(PERMISSIONS.TEMPLATES_EDIT);
  const templateId = getField(formData, "templateId");
  const published = await publishTemplate(templateId);
  if (published) {
    const user = await getCurrentUser();
    if (user) {
      await logAudit(
        user.id,
        AUDIT_ACTIONS.PUBLISH_TEMPLATE,
        "Template",
        templateId,
      );
    }
  }
  revalidatePath(`/templates/${templateId}`);
}

export async function unpublishTemplateAction(formData: FormData) {
  await requirePermission(PERMISSIONS.TEMPLATES_EDIT);
  const templateId = getField(formData, "templateId");
  await unpublishTemplate(templateId);
  const user = await getCurrentUser();
  if (user) {
    await logAudit(
      user.id,
      AUDIT_ACTIONS.UNPUBLISH_TEMPLATE,
      "Template",
      templateId,
    );
  }
  revalidatePath(`/templates/${templateId}`);
}

export async function createNewVersionAction(formData: FormData) {
  await requirePermission(PERMISSIONS.TEMPLATES_CREATE);
  const newTemplateId = await createNewVersion(
    getField(formData, "templateId"),
  );
  const user = await getCurrentUser();
  if (user) {
    await logAudit(
      user.id,
      AUDIT_ACTIONS.CREATE_TEMPLATE_VERSION,
      "Template",
      newTemplateId,
    );
  }
  redirect(`/templates/${newTemplateId}`);
}

export type TemplateImportState =
  | { ok: true; message: string; error?: undefined }
  | { ok: false; error: string; message?: undefined }
  | undefined;

export async function importTemplateAction(
  previousState: TemplateImportState,
  formData: FormData,
): Promise<TemplateImportState> {
  await requirePermission(PERMISSIONS.TEMPLATES_CREATE);
  const translations = await getTranslations("Templates.import");
  const errorTranslations = await getTranslations("Templates.import.errors");

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: errorTranslations("noFile") };
  }

  if (file.size > 1_000_000) {
    return { ok: false, error: errorTranslations("fileTooLarge") };
  }

  let data: TemplateImportJson;
  try {
    const text = (await file.text()).replace(/^\uFEFF/, "");
    data = JSON.parse(text) as TemplateImportJson;
  } catch (error: unknown) {
    console.error(
      "Failed to parse import JSON:",
      error instanceof Error ? error.message : String(error),
    );
    return { ok: false, error: errorTranslations("invalidJson") };
  }

  try {
    const result = await importTemplateFromJson(data, errorTranslations);
    if (!result.ok) {
      return { ok: false, error: result.error };
    }

    const user = await getCurrentUser();
    if (user) {
      await logAudit(
        user.id,
        AUDIT_ACTIONS.IMPORT_TEMPLATE,
        "Template",
        result.templateId,
      );
    }
    return {
      ok: true,
      message: translations("success", { name: result.name }),
    };
  } catch (error: unknown) {
    // Validation above catches known shapes; anything reaching here is a
    // malformed payload our checks missed or an unexpected persistence error.
    console.error(
      "Template import failed:",
      error instanceof Error ? error.message : String(error),
    );
    return {
      ok: false,
      error: errorTranslations("importFailed"),
    };
  }
}
