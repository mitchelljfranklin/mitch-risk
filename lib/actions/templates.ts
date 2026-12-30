"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { requirePermission, getCurrentUser } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { AUDIT_ACTIONS } from "@/lib/db/audit";
import { logAuditBestEffort } from "@/lib/audit-best-effort";
import {
  auditChangesMeta,
  auditChangeValues,
  changedAuditFields,
} from "@/lib/audit-changes";
import { getField } from "@/lib/utils";
import { isPrismaNotFoundOrReferenceError } from "@/lib/prisma-errors";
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
  moveQuestion,
  moveSection,
  publishTemplate,
  unpublishTemplate,
  updateQuestion,
  TemplateConditionalLogicError,
  TemplateUnavailableError,
  updateSection,
  updateTemplate,
  type TemplateImportJson,
} from "@/lib/db/templates";
import {
  questionSchema,
  sectionSchema,
  templateSchema,
  templateValidationErrorKey,
} from "@/lib/schemas/template";

export type FormState =
  | { error: string; ok?: undefined; message?: undefined }
  | { ok: true; message: string; error?: string }
  | undefined;
export type TemplateDetailsState = { ok: boolean; message: string } | undefined;

async function isEditableTemplate(templateId: string): Promise<boolean> {
  const template = await getTemplateStatus(templateId);
  return Boolean(template && template.status === "DRAFT");
}

function isTemplateWriteUnavailable(error: unknown): boolean {
  return (
    error instanceof TemplateUnavailableError ||
    isPrismaNotFoundOrReferenceError(error)
  );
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
    await logAuditBestEffort(
      user.id,
      AUDIT_ACTIONS.CREATE_TEMPLATE,
      "Template",
      template.id,
    );
    if (!hasPermission(user.permissions, PERMISSIONS.TEMPLATES_VIEW)) {
      const newTranslations = await getTranslations("Templates.new.form");
      return { ok: true, message: newTranslations("created") };
    }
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
  if (!(await isEditableTemplate(templateId))) {
    return { ok: false, message: translations("invalidInput") };
  }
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
  try {
    await updateTemplate(templateId, parsed.data);
  } catch (error: unknown) {
    if (isTemplateWriteUnavailable(error)) {
      return { ok: false, message: translations("invalidInput") };
    }
    throw error;
  }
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
    await logAuditBestEffort(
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
  await requirePermission(PERMISSIONS.TEMPLATES_VIEW);
  const templateId = getField(formData, "templateId");
  const template = await getTemplateStatus(templateId);
  if (!template) {
    return;
  }
  let result: Awaited<ReturnType<typeof deleteTemplate>>;
  try {
    result = await deleteTemplate(templateId);
  } catch (error: unknown) {
    if (isTemplateWriteUnavailable(error)) {
      return;
    }
    throw error;
  }
  if (!result.deleted) {
    if (result.reason === "inUse") {
      redirect(
        `/templates/${templateId}?deleteBlocked=${result.assessmentCount}`,
      );
    }
    return;
  }
  const user = await getCurrentUser();
  if (user) {
    await logAuditBestEffort(
      user.id,
      AUDIT_ACTIONS.DELETE_TEMPLATE,
      "Template",
      templateId,
      undefined,
      template.name,
    );
  }
  redirect("/templates");
}

export async function addSectionAction(formData: FormData) {
  const user = await requirePermission(PERMISSIONS.TEMPLATES_EDIT);
  const templateId = getField(formData, "templateId");
  if (!(await isEditableTemplate(templateId))) return;
  const parsed = sectionSchema.safeParse({
    title: getField(formData, "title"),
  });
  if (parsed.success) {
    let section;
    try {
      section = await addSection(templateId, parsed.data.title);
    } catch (error: unknown) {
      if (isTemplateWriteUnavailable(error)) return;
      throw error;
    }
    await logAuditBestEffort(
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
  if (!(await isEditableTemplate(templateId))) return;
  const sectionId = getField(formData, "sectionId");
  if (!(await getSectionForTemplate(templateId, sectionId))) {
    return;
  }
  const parsed = sectionSchema.safeParse({
    title: getField(formData, "title"),
  });
  if (parsed.success) {
    try {
      await updateSection(sectionId, parsed.data.title);
    } catch (error: unknown) {
      if (isTemplateWriteUnavailable(error)) return;
      throw error;
    }
    await logAuditBestEffort(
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
  if (!(await isEditableTemplate(templateId))) return;
  const sectionId = getField(formData, "sectionId");
  if (!(await getSectionForTemplate(templateId, sectionId))) {
    return;
  }
  let deleted = false;
  try {
    deleted = await deleteSection(sectionId);
  } catch (error: unknown) {
    if (isTemplateWriteUnavailable(error)) return;
    throw error;
  }
  if (!deleted) return;
  await logAuditBestEffort(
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
  await requirePermission(PERMISSIONS.TEMPLATES_VIEW);
  const translations = await getTranslations("Templates.errors");
  const templateId = getField(formData, "templateId");
  if (!(await isEditableTemplate(templateId))) {
    return { error: translations("invalidInput") };
  }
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

  if (questionId) {
    try {
      await updateQuestion(questionId, parsed.data);
    } catch (error: unknown) {
      if (error instanceof TemplateConditionalLogicError) {
        return { error: translations("conditionalInvalid") };
      }
      if (isTemplateWriteUnavailable(error)) {
        return { error: translations("invalidInput") };
      }
      throw error;
    }
    await logAuditBestEffort(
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
    let question;
    try {
      question = await addQuestion(sectionId, parsed.data);
    } catch (error: unknown) {
      if (error instanceof TemplateConditionalLogicError) {
        return { error: translations("conditionalInvalid") };
      }
      if (isTemplateWriteUnavailable(error)) {
        return { error: translations("invalidInput") };
      }
      throw error;
    }
    await logAuditBestEffort(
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
  if (!(await isEditableTemplate(templateId))) return;
  const questionId = getField(formData, "questionId");
  if (!(await getQuestionForTemplate(templateId, questionId))) {
    return;
  }
  let deleted = false;
  try {
    deleted = await deleteQuestion(questionId);
  } catch (error: unknown) {
    if (isTemplateWriteUnavailable(error)) return;
    throw error;
  }
  if (!deleted) return;
  await logAuditBestEffort(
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
  if (!(await isEditableTemplate(templateId))) return;
  const sectionId = getField(formData, "sectionId");
  if (!(await getSectionForTemplate(templateId, sectionId))) {
    return;
  }
  const direction = getField(formData, "direction") === "up" ? "up" : "down";
  let moved = false;
  try {
    moved = await moveSection(sectionId, direction);
  } catch (error: unknown) {
    if (isTemplateWriteUnavailable(error)) return;
    throw error;
  }
  if (!moved) return;
  await logAuditBestEffort(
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
  if (!(await isEditableTemplate(templateId))) return;
  const questionId = getField(formData, "questionId");
  if (!(await getQuestionForTemplate(templateId, questionId))) {
    return;
  }
  const direction = getField(formData, "direction") === "up" ? "up" : "down";
  let moved = false;
  try {
    moved = await moveQuestion(questionId, direction);
  } catch (error: unknown) {
    if (isTemplateWriteUnavailable(error)) return;
    throw error;
  }
  if (!moved) return;
  await logAuditBestEffort(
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
  await requirePermission(PERMISSIONS.TEMPLATES_VIEW);
  const templateId = getField(formData, "templateId");
  let newId: string;
  try {
    newId = await duplicateTemplate(templateId);
  } catch (error: unknown) {
    if (isTemplateWriteUnavailable(error)) return;
    throw error;
  }
  const user = await getCurrentUser();
  if (user) {
    await logAuditBestEffort(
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
  let published;
  try {
    published = await publishTemplate(templateId);
  } catch (error: unknown) {
    if (isTemplateWriteUnavailable(error)) return;
    throw error;
  }
  if (published) {
    const user = await getCurrentUser();
    if (user) {
      await logAuditBestEffort(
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
  let unpublished;
  try {
    unpublished = await unpublishTemplate(templateId);
  } catch (error: unknown) {
    if (isTemplateWriteUnavailable(error)) return;
    throw error;
  }
  if (!unpublished) return;
  const user = await getCurrentUser();
  if (user) {
    await logAuditBestEffort(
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
  await requirePermission(PERMISSIONS.TEMPLATES_VIEW);
  let newTemplateId: string;
  try {
    newTemplateId = await createNewVersion(getField(formData, "templateId"));
  } catch (error: unknown) {
    if (isTemplateWriteUnavailable(error)) return;
    throw error;
  }
  const user = await getCurrentUser();
  if (user) {
    await logAuditBestEffort(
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

  let result: Awaited<ReturnType<typeof importTemplateFromJson>>;
  try {
    result = await importTemplateFromJson(data, errorTranslations);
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
  if (!result.ok) {
    return { ok: false, error: result.error };
  }

  const user = await getCurrentUser();
  if (user) {
    await logAuditBestEffort(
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
}
