"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { requirePermission, getCurrentUser } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { sendEmail } from "@/lib/email/mailer";
import { env } from "@/lib/env";
import { AUDIT_ACTIONS } from "@/lib/db/audit";
import { logAuditBestEffort } from "@/lib/audit-best-effort";
import {
  auditChangesMeta,
  auditChangeValues,
  changedAuditFields,
} from "@/lib/audit-changes";
import { getField } from "@/lib/utils";
import { isPrismaNotFoundOrReferenceError } from "@/lib/prisma-errors";
import { invalidEmailList, parseEmailList } from "@/lib/report-schedule";
import {
  createAssessment,
  deleteAssessment,
  extendAssessmentToken,
  getAssessmentAuditSnapshot,
  getAssessmentForEmail,
  getAssessmentPortalToken,
  getAssessmentProgressByIds,
  getAssessmentTitle,
  listAssessmentsForExport,
  regenerateAssessmentToken,
  revokeAssessmentToken,
  sendAssessment,
  setAssessmentRecipients,
  updateAssessment,
} from "@/lib/db/assessments";
import {
  assessmentSchema,
  assessmentValidationErrorKey,
  selfAssessmentSchema,
  updateAssessmentSchema,
} from "@/lib/schemas/assessment";
import { isPasswordWithinMaxBytes } from "@/lib/schemas/auth";
import {
  normalizeOptionalSelectValue,
  UNASSIGNED_SELECT_VALUE,
} from "@/lib/select-values";
import {
  countTemplateQuestions,
  getTemplateMetadata,
  getTemplateStatus,
} from "@/lib/db/templates";
import {
  findOrCreateInternalVendor,
  getVendorContactDetails,
  getVendorName,
} from "@/lib/db/vendors";
import { getAssignableUser } from "@/lib/db/users";
import { buildAssessmentFilters } from "@/lib/assessment-filters";
import {
  buildAssessmentCsv,
  type AssessmentCsvRow,
} from "@/lib/assessment-csv";

export type AssessmentFormState =
  { ok?: boolean; error?: string; message?: string } | undefined;

export async function createAssessmentAction(
  previousState: AssessmentFormState,
  formData: FormData,
): Promise<AssessmentFormState> {
  const actor = await requirePermission(PERMISSIONS.ASSESSMENTS_CREATE);
  await requirePermission(PERMISSIONS.VENDORS_VIEW);
  const translations = await getTranslations("Assessments.errors");
  const parsed = assessmentSchema.safeParse({
    vendorId: getField(formData, "vendorId"),
    title: getField(formData, "title"),
    templateId: getField(formData, "templateId"),
    dueDate: getField(formData, "dueDate"),
    reviewerId: normalizeOptionalSelectValue(
      getField(formData, "reviewerId"),
      UNASSIGNED_SELECT_VALUE,
    ),
  });
  if (!parsed.success) {
    return {
      error: translations(assessmentValidationErrorKey(parsed.error)),
    };
  }
  const { vendorId, ...input } = parsed.data;
  const [vendor, template, templateQuestionCount] = await Promise.all([
    getVendorName(vendorId),
    getTemplateStatus(input.templateId),
    countTemplateQuestions(input.templateId),
  ]);
  if (!vendor) {
    return { error: translations("vendorRequired") };
  }
  if (
    !template ||
    template.status !== "PUBLISHED" ||
    templateQuestionCount === 0
  ) {
    return { error: translations("invalidInput") };
  }
  if (input.reviewerId) {
    const reviewer = await getAssignableUser(input.reviewerId);
    if (!reviewer) {
      return { error: translations("invalidInput") };
    }
  }
  const assessment = await createAssessment(vendorId, input);
  await logAuditBestEffort(
    actor.id,
    AUDIT_ACTIONS.CREATE_ASSESSMENT,
    "Assessment",
    assessment.id,
  );
  if (!hasPermission(actor.permissions, PERMISSIONS.ASSESSMENTS_VIEW)) {
    return { ok: true, message: translations("created") };
  }
  redirect(`/assessments/${assessment.id}`);
}

export async function exportAssessmentsCsvAction(
  input: unknown,
): Promise<string> {
  const actor = await requirePermission(PERMISSIONS.ASSESSMENTS_VIEW);
  const canViewVendors = hasPermission(
    actor.permissions,
    PERMISSIONS.VENDORS_VIEW,
  );
  const filters = buildAssessmentFilters(input, actor.id, { canViewVendors });
  const assessments = await listAssessmentsForExport(filters);
  const progressByAssessment = await getAssessmentProgressByIds(
    assessments.map((assessment) => assessment.id),
  );
  const rows: AssessmentCsvRow[] = assessments.map((assessment) => ({
    id: assessment.id,
    title: assessment.title,
    vendorName: assessment.vendor.name,
    vendorTier: canViewVendors ? assessment.vendor.tier : null,
    status: assessment.status,
    progressPercent: progressByAssessment.get(assessment.id)?.percent ?? 0,
    score: assessment.score,
    dueDate: assessment.dueDate
      ? assessment.dueDate.toISOString().slice(0, 10)
      : null,
    templateName: assessment.template?.name ?? null,
    templateVersion: assessment.template?.version ?? null,
    reviewerName: assessment.reviewer?.name ?? null,
    recurrence: assessment.recurrence,
    nextRunAt: assessment.nextRunAt
      ? assessment.nextRunAt.toISOString().slice(0, 10)
      : null,
  }));
  return buildAssessmentCsv(rows);
}

export type SendActionState = {
  ok: boolean;
  message?: string;
  warning?: boolean;
};

export async function sendAssessmentAction(
  formData: FormData,
): Promise<SendActionState> {
  await requirePermission(PERMISSIONS.ASSESSMENTS_CREATE);
  const translations = await getTranslations("Assessments.errors");
  const assessmentId = getField(formData, "assessmentId");
  const portalPassword = getField(formData, "portalPassword") || undefined;
  if (portalPassword && !isPasswordWithinMaxBytes(portalPassword)) {
    return { ok: false, message: translations("passwordTooLong") };
  }
  try {
    await sendAssessment(assessmentId, portalPassword);
  } catch {
    return { ok: false, message: translations("invalidInput") };
  }

  const user = await getCurrentUser();
  if (user) {
    await logAuditBestEffort(
      user.id,
      AUDIT_ACTIONS.SEND_ASSESSMENT,
      "Assessment",
      assessmentId,
    );
  }

  const sent = await getAssessmentForEmail(assessmentId);
  if (!sent?.accessToken) {
    return {
      ok: true,
      warning: true,
      message: translations("emailFailed"),
    };
  }
  const portalUrl = `${env.APP_URL}/portal/${sent.accessToken}`;
  const templateType = portalPassword ? "invite-password" : "invite";
  let result: Awaited<ReturnType<typeof sendEmail>>;
  try {
    result = await sendEmail(
      sent.vendorContactEmail,
      templateType,
      {
        vendorName: sent.vendorName,
        assessmentTitle: sent.title,
        portalUrl,
        dueDate: sent.dueDate ? sent.dueDate.toISOString().slice(0, 10) : "",
        portalPassword: portalPassword ?? "",
      },
      { assessmentId, sentById: user?.id },
    );
  } catch (error: unknown) {
    console.error(
      "Failed to send assessment invitation:",
      error instanceof Error ? error.message : String(error),
    );
    return {
      ok: true,
      warning: true,
      message: translations("emailFailed"),
    };
  }
  if (!result.ok) {
    return {
      ok: true,
      warning: true,
      message: translations("emailFailed"),
    };
  }
  try {
    await setAssessmentRecipients(assessmentId, [sent.vendorContactEmail]);
  } catch (error: unknown) {
    console.error(
      "Failed to record assessment recipients:",
      error instanceof Error ? error.message : String(error),
    );
    throw error;
  }
  return { ok: true };
}

export async function generateLinkAction(
  formData: FormData,
): Promise<SendActionState> {
  await requirePermission(PERMISSIONS.ASSESSMENTS_EDIT);
  const translations = await getTranslations("Assessments.errors");
  const assessmentId = getField(formData, "assessmentId");
  const portalPassword = getField(formData, "portalPassword") || undefined;
  if (portalPassword && !isPasswordWithinMaxBytes(portalPassword)) {
    return { ok: false, message: translations("passwordTooLong") };
  }
  try {
    await sendAssessment(assessmentId, portalPassword);
  } catch {
    return { ok: false, message: translations("invalidInput") };
  }

  const user = await getCurrentUser();
  if (user) {
    await logAuditBestEffort(
      user.id,
      AUDIT_ACTIONS.SEND_ASSESSMENT,
      "Assessment",
      assessmentId,
    );
  }
  return { ok: true };
}

const MAX_CUSTOM_EMAIL_RECIPIENTS = 20;

export async function sendToCustomEmailAction(
  formData: FormData,
): Promise<SendActionState> {
  await requirePermission(PERMISSIONS.ASSESSMENTS_CREATE);
  const translations = await getTranslations("Assessments.errors");
  const assessmentId = getField(formData, "assessmentId");
  const customEmail = getField(formData, "customEmail").trim();

  if (!customEmail) {
    return { ok: false, message: translations("invalidInput") };
  }

  const emails = parseEmailList(customEmail);
  if (
    emails.length === 0 ||
    emails.length > MAX_CUSTOM_EMAIL_RECIPIENTS ||
    invalidEmailList(emails).length > 0
  ) {
    return { ok: false, message: translations("invalidInput") };
  }

  const portalPassword = getField(formData, "portalPassword") || undefined;
  if (portalPassword && !isPasswordWithinMaxBytes(portalPassword)) {
    return { ok: false, message: translations("passwordTooLong") };
  }
  try {
    await sendAssessment(assessmentId, portalPassword);
  } catch {
    return { ok: false, message: translations("invalidInput") };
  }

  const user = await getCurrentUser();
  if (user) {
    await logAuditBestEffort(
      user.id,
      AUDIT_ACTIONS.SEND_ASSESSMENT,
      "Assessment",
      assessmentId,
    );
  }

  const sent = await getAssessmentForEmail(assessmentId);
  if (!sent?.accessToken) {
    return {
      ok: true,
      warning: true,
      message: translations("emailFailed"),
    };
  }
  const portalUrl = `${env.APP_URL}/portal/${sent.accessToken}`;
  const templateType = portalPassword ? "invite-password" : "invite";
  const delivered: string[] = [];
  for (const email of emails) {
    try {
      const result = await sendEmail(
        email,
        templateType,
        {
          vendorName: sent.vendorName,
          assessmentTitle: sent.title,
          portalUrl,
          dueDate: sent.dueDate ? sent.dueDate.toISOString().slice(0, 10) : "",
          portalPassword: portalPassword ?? "",
        },
        { assessmentId, sentById: user?.id },
      );
      if (result.ok) {
        delivered.push(email);
      }
    } catch (error: unknown) {
      console.error(
        "Failed to send custom assessment invitation:",
        error instanceof Error ? error.message : String(error),
      );
    }
  }
  if (delivered.length > 0) {
    await setAssessmentRecipients(assessmentId, delivered);
  }
  if (delivered.length < emails.length) {
    return {
      ok: true,
      warning: true,
      message: translations("emailFailed"),
    };
  }
  return { ok: true };
}

export type UpdateAssessmentState =
  { ok: boolean; message: string } | undefined;

export async function updateAssessmentAction(
  previousState: UpdateAssessmentState,
  formData: FormData,
): Promise<UpdateAssessmentState> {
  await requirePermission(PERMISSIONS.ASSESSMENTS_EDIT);
  const translations = await getTranslations("Assessments.errors");
  const assessmentId = getField(formData, "assessmentId");

  // Same bounds as creation - unvalidated values previously reached Prisma
  // raw and an impossible or garbage due date crashed into a bare 500.
  const parsed = updateAssessmentSchema.safeParse({
    title: getField(formData, "title"),
    dueDate: getField(formData, "dueDate") ?? "",
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: translations(assessmentValidationErrorKey(parsed.error)),
    };
  }

  const before = await getAssessmentAuditSnapshot(assessmentId);
  if (!before || before.status !== "DRAFT") {
    return { ok: false, message: translations("invalidInput") };
  }
  const updated = await updateAssessment(assessmentId, parsed.data);
  if (updated.count === 0) {
    return { ok: false, message: translations("invalidInput") };
  }
  const beforeValues = before as unknown as Record<string, unknown>;
  const afterValues = parsed.data as unknown as Record<string, unknown>;
  const changes = changedAuditFields(beforeValues, afterValues, [
    "title",
    "dueDate",
  ]);
  const meta = auditChangesMeta(
    changes,
    auditChangeValues(beforeValues, afterValues, changes),
  );
  const user = await getCurrentUser();
  if (user && meta) {
    await logAuditBestEffort(
      user.id,
      AUDIT_ACTIONS.UPDATE_ASSESSMENT,
      "Assessment",
      assessmentId,
      meta,
    );
  }
  return { ok: true, message: translations("saved") };
}

export async function revokeAssessmentAction(formData: FormData) {
  await requirePermission(PERMISSIONS.ASSESSMENTS_EDIT);
  const assessmentId = getField(formData, "assessmentId");
  try {
    await revokeAssessmentToken(assessmentId);
  } catch (error: unknown) {
    if (isPrismaNotFoundOrReferenceError(error)) return;
    throw error;
  }
  const user = await getCurrentUser();
  if (user) {
    await logAuditBestEffort(
      user.id,
      AUDIT_ACTIONS.REVOKE_ASSESSMENT,
      "Assessment",
      assessmentId,
    );
  }
  revalidatePath(`/assessments/${assessmentId}`);
}

export async function extendAssessmentAction(formData: FormData) {
  await requirePermission(PERMISSIONS.ASSESSMENTS_EDIT);
  const assessmentId = getField(formData, "assessmentId");
  try {
    await extendAssessmentToken(assessmentId);
  } catch (error: unknown) {
    if (isPrismaNotFoundOrReferenceError(error)) return;
    throw error;
  }
  const user = await getCurrentUser();
  if (user) {
    await logAuditBestEffort(
      user.id,
      AUDIT_ACTIONS.EXTEND_ASSESSMENT,
      "Assessment",
      assessmentId,
    );
  }
  revalidatePath(`/assessments/${assessmentId}`);
}

export async function regenerateAssessmentAction(formData: FormData) {
  await requirePermission(PERMISSIONS.ASSESSMENTS_EDIT);
  const assessmentId = getField(formData, "assessmentId");
  try {
    await regenerateAssessmentToken(assessmentId);
  } catch (error: unknown) {
    if (isPrismaNotFoundOrReferenceError(error)) return;
    throw error;
  }
  const user = await getCurrentUser();
  if (user) {
    await logAuditBestEffort(
      user.id,
      AUDIT_ACTIONS.REGENERATE_ASSESSMENT,
      "Assessment",
      assessmentId,
    );
  }
  revalidatePath(`/assessments/${assessmentId}`);
}

export async function deleteAssessmentAction(formData: FormData) {
  await requirePermission(PERMISSIONS.ASSESSMENTS_DELETE);
  const assessmentId = getField(formData, "assessmentId");
  const assessment = await getAssessmentTitle(assessmentId);
  if (!assessment) {
    return;
  }
  try {
    await deleteAssessment(assessmentId);
  } catch (error: unknown) {
    if (isPrismaNotFoundOrReferenceError(error)) {
      return;
    }
    throw error;
  }
  const user = await getCurrentUser();
  if (user) {
    await logAuditBestEffort(
      user.id,
      AUDIT_ACTIONS.DELETE_ASSESSMENT,
      "Assessment",
      assessmentId,
      undefined,
      assessment.title || assessmentId,
    );
  }
  redirect("/assessments");
}

export type BulkSendState =
  | {
      ok: boolean;
      message: string;
      sent?: number;
      skipped?: number;
      emailFailed?: number;
      sentVendorIds?: string[];
    }
  | undefined;

type BulkVendorResult =
  { status: "sent"; emailFailed: boolean } | { status: "skipped" };

async function processBulkVendorSend(params: {
  vendorId: string;
  templateId: string;
  dueDate: string;
  reviewerId: string;
  portalPassword: string | undefined;
  user: { id: string } | null;
}): Promise<BulkVendorResult> {
  const [vendor, template] = await Promise.all([
    getVendorContactDetails(params.vendorId),
    getTemplateMetadata(params.templateId),
  ]);
  if (!vendor) {
    console.error(`[bulk-send] vendor not found: ${params.vendorId}`);
    return { status: "skipped" };
  }

  const assessment = await createAssessment(params.vendorId, {
    title: `${template?.name ?? "Assessment"} — ${vendor.name}`,
    templateId: params.templateId,
    dueDate: params.dueDate,
    reviewerId: params.reviewerId || "",
  });

  try {
    await sendAssessment(assessment.id, params.portalPassword);
  } catch (error: unknown) {
    try {
      await deleteAssessment(assessment.id);
    } catch (cleanupError: unknown) {
      console.error(
        `[bulk-send] failed to remove draft after send failure (assessment ${assessment.id}):`,
        cleanupError instanceof Error
          ? cleanupError.message
          : String(cleanupError),
      );
    }
    throw error;
  }

  if (params.user) {
    await logAuditBestEffort(
      params.user.id,
      AUDIT_ACTIONS.CREATE_ASSESSMENT,
      "Assessment",
      assessment.id,
    );
    await logAuditBestEffort(
      params.user.id,
      AUDIT_ACTIONS.SEND_ASSESSMENT,
      "Assessment",
      assessment.id,
    );
  }

  let hasEmailFailed = false;
  if (vendor.contactEmail) {
    let sent: Awaited<ReturnType<typeof getAssessmentForEmail>> = null;
    try {
      sent = await getAssessmentForEmail(assessment.id);
    } catch (error: unknown) {
      hasEmailFailed = true;
      console.error(
        `[bulk-send] failed to load invitation token for vendor ${params.vendorId} (assessment ${assessment.id}):`,
        error instanceof Error ? error.message : String(error),
      );
    }
    if (!sent?.accessToken) {
      hasEmailFailed = true;
    } else {
      const portalUrl = `${env.APP_URL}/portal/${sent.accessToken}`;
      let emailResult: Awaited<ReturnType<typeof sendEmail>> | null = null;
      try {
        emailResult = await sendEmail(
          vendor.contactEmail,
          params.portalPassword ? "invite-password" : "invite",
          {
            vendorName: vendor.name,
            assessmentTitle: sent.title,
            portalUrl,
            dueDate: params.dueDate,
            portalPassword: params.portalPassword ?? "",
          },
          { assessmentId: assessment.id, sentById: params.user?.id },
        );
      } catch (error: unknown) {
        hasEmailFailed = true;
        console.error(
          `[bulk-send] email failed for vendor ${params.vendorId} (assessment ${assessment.id}):`,
          error instanceof Error ? error.message : String(error),
        );
      }
      if (emailResult?.ok) {
        await setAssessmentRecipients(assessment.id, [vendor.contactEmail]);
      } else if (emailResult) {
        hasEmailFailed = true;
      }
    }
  }

  return { status: "sent", emailFailed: hasEmailFailed };
}

const MAX_BULK_VENDORS = 500;

export async function sendBulkAssessmentsAction(
  previousState: BulkSendState,
  formData: FormData,
): Promise<BulkSendState> {
  await requirePermission(PERMISSIONS.ASSESSMENTS_CREATE);
  await requirePermission(PERMISSIONS.VENDORS_VIEW);
  const translations = await getTranslations("BulkSend");
  const errorTranslations = await getTranslations("Assessments.errors");

  const templateId = getField(formData, "templateId");
  const dueDate = getField(formData, "dueDate");
  const reviewerId = normalizeOptionalSelectValue(
    getField(formData, "reviewerId"),
    UNASSIGNED_SELECT_VALUE,
  );
  const portalPassword = getField(formData, "portalPassword") || undefined;
  const rawVendorIds = formData
    .getAll("vendorIds")
    .map((value) => String(value).trim())
    .filter(Boolean);
  const vendorIds = [...new Set(rawVendorIds)];

  if (portalPassword && !isPasswordWithinMaxBytes(portalPassword)) {
    return { ok: false, message: errorTranslations("passwordTooLong") };
  }
  if (!templateId) {
    return { ok: false, message: translations("errors.noTemplate") };
  }
  const parsed = assessmentSchema
    .pick({ templateId: true, dueDate: true, reviewerId: true })
    .safeParse({ templateId, dueDate, reviewerId });
  if (!parsed.success) {
    return {
      ok: false,
      message: errorTranslations(assessmentValidationErrorKey(parsed.error)),
    };
  }
  if (vendorIds.length === 0) {
    return { ok: false, message: translations("errors.noVendors") };
  }
  if (vendorIds.length > MAX_BULK_VENDORS) {
    return { ok: false, message: errorTranslations("invalidInput") };
  }
  const [template, templateQuestionCount] = await Promise.all([
    getTemplateStatus(parsed.data.templateId),
    countTemplateQuestions(parsed.data.templateId),
  ]);
  if (!template || template.status !== "PUBLISHED") {
    return { ok: false, message: translations("errors.noTemplate") };
  }
  if (templateQuestionCount === 0) {
    return { ok: false, message: errorTranslations("invalidInput") };
  }
  if (parsed.data.reviewerId) {
    const reviewer = await getAssignableUser(parsed.data.reviewerId);
    if (!reviewer) {
      return { ok: false, message: errorTranslations("invalidInput") };
    }
  }

  const user = await getCurrentUser();
  let sentCount = 0;
  let skippedCount = 0;
  let emailFailedCount = 0;
  const sentVendorIds: string[] = [];

  for (const vendorId of vendorIds) {
    try {
      const result = await processBulkVendorSend({
        vendorId,
        templateId: parsed.data.templateId,
        dueDate: parsed.data.dueDate,
        reviewerId: parsed.data.reviewerId,
        portalPassword,
        user,
      });

      if (result.status === "sent") {
        sentCount++;
        sentVendorIds.push(vendorId);
        if (result.emailFailed) {
          emailFailedCount++;
        }
      } else {
        skippedCount++;
      }
    } catch (error: unknown) {
      skippedCount++;
      console.error(
        `[bulk-send] failed to send for vendor ${vendorId}:`,
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  const messageParts = [translations("sentCount", { count: sentCount })];
  if (skippedCount > 0) {
    messageParts.push(translations("skippedCount", { count: skippedCount }));
  }
  if (emailFailedCount > 0) {
    messageParts.push(
      translations("emailFailedCount", { count: emailFailedCount }),
    );
  }

  return {
    ok: sentCount > 0,
    message: `${messageParts.join(". ")}.`,
    sent: sentCount,
    skipped: skippedCount,
    emailFailed: emailFailedCount,
    sentVendorIds,
  };
}

export async function createAndStartSelfAssessmentAction(
  formData: FormData,
): Promise<AssessmentFormState & { portalUrl?: string }> {
  const actor = await requirePermission(PERMISSIONS.ASSESSMENTS_CREATE);
  await requirePermission(PERMISSIONS.ASSESSMENTS_EDIT);
  const translations = await getTranslations("Assessments.errors");

  const parsed = selfAssessmentSchema.safeParse({
    title: getField(formData, "title"),
    templateId: getField(formData, "templateId"),
    dueDate: getField(formData, "dueDate"),
  });
  if (!parsed.success) {
    return {
      error: translations(assessmentValidationErrorKey(parsed.error)),
    };
  }

  const [template, templateQuestionCount] = await Promise.all([
    getTemplateStatus(parsed.data.templateId),
    countTemplateQuestions(parsed.data.templateId),
  ]);
  if (
    !template ||
    template.status !== "PUBLISHED" ||
    templateQuestionCount === 0
  ) {
    return { error: translations("invalidInput") };
  }

  const vendor = await findOrCreateInternalVendor(actor.id);
  const assessment = await createAssessment(vendor.id, {
    ...parsed.data,
    reviewerId: "",
  });
  try {
    await sendAssessment(assessment.id);
  } catch (error: unknown) {
    console.error(
      "Failed to start self-assessment; removing draft:",
      error instanceof Error ? error.message : String(error),
    );
    try {
      await deleteAssessment(assessment.id);
    } catch (cleanupError: unknown) {
      console.error(
        "Failed to remove orphaned self-assessment draft:",
        cleanupError instanceof Error
          ? cleanupError.message
          : String(cleanupError),
      );
    }
    return { error: translations("startFailed") };
  }
  await logAuditBestEffort(
    actor.id,
    AUDIT_ACTIONS.CREATE_ASSESSMENT,
    "Assessment",
    assessment.id,
  );
  await logAuditBestEffort(
    actor.id,
    AUDIT_ACTIONS.SEND_ASSESSMENT,
    "Assessment",
    assessment.id,
  );

  const sent = await getAssessmentPortalToken(assessment.id);
  const portalUrl = sent ? `${env.APP_URL}/portal/${sent}` : null;

  if (!portalUrl) {
    return {
      error: translations("portalLinkFailed"),
    };
  }

  return {
    ok: true,
    message: translations("started"),
    portalUrl,
  };
}
