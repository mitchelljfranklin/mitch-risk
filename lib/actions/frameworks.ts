"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { requirePermission } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import { AUDIT_ACTIONS } from "@/lib/db/audit";
import { logAuditBestEffort } from "@/lib/audit-best-effort";
import { getField } from "@/lib/utils";
import {
  isPrismaNotFoundOrReferenceError,
  isPrismaUniqueConstraintError,
} from "@/lib/prisma-errors";
import {
  deleteFrameworkWithResponsibilityCleanup,
  createFrameworkWithControls,
  getFramework,
  getMappedControlCountForFramework,
} from "@/lib/db/frameworks";
import { setControlSharedResponsibilityAndReconcile } from "@/lib/db/customer-responsibility";
import { storage } from "@/lib/storage";
import { parseCsvRows } from "@/lib/csv-parser";
import {
  frameworkCsvRowSchema,
  frameworkImportSchema,
} from "@/lib/schemas/framework";

export type FrameworkImportState = {
  ok: boolean;
  message: string;
  frameworkId?: string;
};

export async function importFrameworkAction(
  _previousState: FrameworkImportState,
  formData: FormData,
): Promise<FrameworkImportState> {
  const user = await requirePermission(PERMISSIONS.FRAMEWORKS_EDIT);
  const translations = await getTranslations("Frameworks.import");
  const errorTranslations = await getTranslations("Frameworks.import.errors");

  const name = getField(formData, "name").trim();
  const version = getField(formData, "version").trim();
  const description = getField(formData, "description").trim();
  const rawFile = formData.get("csvFile");
  const file = rawFile instanceof File ? rawFile : null;

  const meta = frameworkImportSchema.safeParse({ name, version, description });
  if (!meta.success) {
    const firstIssue = meta.error.issues[0];
    const field = firstIssue?.path[0];
    if (field === "name") {
      return {
        ok: false,
        message:
          firstIssue?.code === "too_big"
            ? errorTranslations("nameTooLong")
            : errorTranslations("nameRequired"),
      };
    }
    if (field === "version") {
      return {
        ok: false,
        message:
          firstIssue?.code === "too_big"
            ? errorTranslations("versionTooLong")
            : errorTranslations("versionRequired"),
      };
    }
    if (field === "description") {
      return { ok: false, message: errorTranslations("descriptionTooLong") };
    }
    return { ok: false, message: errorTranslations("invalidInput") };
  }

  if (!file) {
    return { ok: false, message: errorTranslations("noFile") };
  }

  if (!file.name.toLowerCase().endsWith(".csv")) {
    return { ok: false, message: errorTranslations("invalidFileType") };
  }

  if (file.size > 1_000_000) {
    return { ok: false, message: errorTranslations("tooLarge") };
  }

  const text = await file.text();
  if (text.length > 1_000_000) {
    return { ok: false, message: errorTranslations("tooLarge") };
  }

  const rows = parseCsvRows(text);
  if (rows.length < 2) {
    return { ok: false, message: errorTranslations("noRows") };
  }

  const expectedHeaders = ["domain", "code", "title"];
  const header = rows[0].map((cell) => cell.trim().toLowerCase());
  const missing = expectedHeaders.filter(
    (expected) => !header.includes(expected),
  );
  if (missing.length > 0) {
    return {
      ok: false,
      message: errorTranslations("missingColumns", {
        columns: missing.join(", "),
        expected: expectedHeaders.join(", "),
      }),
    };
  }

  const domainIndex = header.indexOf("domain");
  const codeIndex = header.indexOf("code");
  const titleIndex = header.indexOf("title");
  const guidanceIndex = header.indexOf("guidance");
  const sharedIndex = header.indexOf("is_shared_responsibility");

  const controls: {
    domain: string;
    code: string;
    title: string;
    guidance: string;
    order: number;
    isSharedResponsibility: boolean;
  }[] = [];

  const seenCodes = new Set<string>();

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (row.every((cell) => cell.trim() === "")) {
      continue;
    }
    const parsed = frameworkCsvRowSchema.safeParse({
      domain: row[domainIndex]?.trim() ?? "",
      code: row[codeIndex]?.trim() ?? "",
      title: row[titleIndex]?.trim() ?? "",
      guidance: guidanceIndex >= 0 ? (row[guidanceIndex]?.trim() ?? "") : "",
      isSharedResponsibility:
        sharedIndex >= 0 ? row[sharedIndex]?.trim() : "false",
    });

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      const field = firstIssue?.path[0];
      let message = errorTranslations("rowInvalid", { row: i + 1 });
      if (field === "domain") {
        message = errorTranslations("rowDomainRequired", { row: i + 1 });
      } else if (field === "code") {
        message = errorTranslations("rowCodeRequired", { row: i + 1 });
      } else if (field === "title") {
        message = errorTranslations("rowTitleRequired", { row: i + 1 });
      }
      return { ok: false, message };
    }

    if (seenCodes.has(parsed.data.code)) {
      return {
        ok: false,
        message: errorTranslations("duplicateCode", {
          row: i + 1,
          code: parsed.data.code,
        }),
      };
    }
    seenCodes.add(parsed.data.code);

    controls.push({
      domain: parsed.data.domain,
      code: parsed.data.code,
      title: parsed.data.title,
      guidance: parsed.data.guidance,
      order: controls.length,
      isSharedResponsibility: parsed.data.isSharedResponsibility,
    });
  }

  if (controls.length === 0) {
    return { ok: false, message: errorTranslations("noRows") };
  }

  let framework;
  try {
    framework = await createFrameworkWithControls({
      name: meta.data.name,
      version: meta.data.version,
      description: meta.data.description,
      controls: controls.map((control) => ({
        domain: control.domain,
        code: control.code,
        title: control.title,
        guidance: control.guidance,
        order: control.order,
        isSharedResponsibility: control.isSharedResponsibility,
      })),
    });
  } catch (error) {
    if (isPrismaUniqueConstraintError(error)) {
      return {
        ok: false,
        message: errorTranslations("duplicateFramework", {
          name: meta.data.name,
          version: meta.data.version,
        }),
      };
    }
    throw error;
  }

  await logAuditBestEffort(
    user.id,
    AUDIT_ACTIONS.CREATE_FRAMEWORK,
    "Framework",
    framework.id,
  );

  return {
    ok: true,
    message: translations("form.success", {
      name: framework.name,
      version: framework.version,
      count: controls.length,
    }),
    frameworkId: framework.id,
  };
}

export async function deleteFrameworkAction(formData: FormData) {
  const user = await requirePermission(PERMISSIONS.FRAMEWORKS_DELETE);
  const frameworkId = getField(formData, "frameworkId");
  const framework = await getFramework(frameworkId);

  // Deleting a framework cascades its controls away and silently strips every
  // question→control mapping that references them, corrupting coverage and
  // radar data for all templates. Block while any of its controls are mapped;
  // the caller must unmap them first.
  const mappedCount = await getMappedControlCountForFramework(frameworkId);
  if (mappedCount > 0) {
    // Surface the block on the list page rather than failing silently.
    redirect(
      `/frameworks?deleteBlocked=${encodeURIComponent(String(mappedCount))}`,
    );
  }

  const { deleted, removedAttachmentKeys } =
    await deleteFrameworkWithResponsibilityCleanup(frameworkId);
  if (!deleted) {
    const currentMappedCount =
      await getMappedControlCountForFramework(frameworkId);
    if (currentMappedCount > 0) {
      redirect(
        `/frameworks?deleteBlocked=${encodeURIComponent(
          String(currentMappedCount),
        )}`,
      );
    }
    redirect("/frameworks");
  }

  for (const storageKey of removedAttachmentKeys) {
    try {
      await storage.delete(storageKey);
    } catch (error: unknown) {
      console.error(
        "Failed to delete stale responsibility attachment:",
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  await logAuditBestEffort(
    user.id,
    AUDIT_ACTIONS.DELETE_FRAMEWORK,
    "Framework",
    frameworkId,
    framework?.version ? { version: framework.version } : undefined,
    framework?.name ?? frameworkId,
  );
  redirect("/frameworks");
}

export async function toggleSharedResponsibilityAction(formData: FormData) {
  const user = await requirePermission(PERMISSIONS.FRAMEWORKS_EDIT);

  const controlId = getField(formData, "controlId");
  const value = getField(formData, "isShared");

  if (!controlId) {
    return;
  }

  const isShared = value === "true";
  let result: Awaited<
    ReturnType<typeof setControlSharedResponsibilityAndReconcile>
  >;
  try {
    result = await setControlSharedResponsibilityAndReconcile(
      controlId,
      isShared,
    );
  } catch (error: unknown) {
    if (isPrismaNotFoundOrReferenceError(error)) {
      return;
    }
    throw error;
  }

  for (const storageKey of result.removedAttachmentKeys) {
    try {
      await storage.delete(storageKey);
    } catch (error: unknown) {
      console.error(
        "Failed to delete stale responsibility attachment:",
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  await logAuditBestEffort(
    user.id,
    isShared
      ? AUDIT_ACTIONS.MARK_CONTROL_SHARED
      : AUDIT_ACTIONS.UNMARK_CONTROL_SHARED,
    "Control",
    controlId,
    { code: result.control.code, framework: result.control.frameworkId },
  );

  revalidatePath(`/frameworks/${result.control.frameworkId}`);
  revalidatePath(
    `/frameworks/${result.control.frameworkId}/controls/${controlId}`,
  );
  for (const vendorId of result.affectedVendorIds) {
    revalidatePath(`/vendors/${vendorId}`);
  }
}
