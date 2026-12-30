import { authenticateRequest, authResultHasPermission } from "@/lib/api-auth";
import { logApiAudit } from "@/lib/api-audit";
import { apiError, runApiHandler } from "@/lib/api-response";
import { PERMISSIONS } from "@/lib/permissions";
import { AUDIT_ACTIONS } from "@/lib/db/audit";
import {
  deleteFrameworkWithResponsibilityCleanup,
  getFramework,
  getMappedControlCountForFramework,
  listControls,
} from "@/lib/db/frameworks";
import { storage } from "@/lib/storage";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ frameworkId: string }> },
) {
  return runApiHandler(async () => {
    const auth = await authenticateRequest(request);
    if (!auth) return apiError("Unauthorized", 401);
    if (!authResultHasPermission(auth, PERMISSIONS.FRAMEWORKS_VIEW))
      return apiError("Forbidden", 403);

    const { frameworkId } = await params;
    const framework = await getFramework(frameworkId);
    if (!framework) return apiError("Not found", 404);

    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search");
    if (search && search.length > 200) {
      return apiError("Invalid search query", 400);
    }
    const controls = await listControls(frameworkId, search ?? undefined);

    return Response.json({
      id: framework.id,
      name: framework.name,
      version: framework.version,
      description: framework.description,
      controls: controls.map((control) => ({
        id: control.id,
        domain: control.domain,
        code: control.code,
        title: control.title,
        guidance: control.guidance,
        order: control.order,
        isSharedResponsibility: control.isSharedResponsibility,
      })),
    });
  });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ frameworkId: string }> },
) {
  return runApiHandler(async () => {
    const auth = await authenticateRequest(request);
    if (!auth) return apiError("Unauthorized", 401);
    if (!authResultHasPermission(auth, PERMISSIONS.FRAMEWORKS_DELETE))
      return apiError("Forbidden", 403);

    const { frameworkId } = await params;
    const framework = await getFramework(frameworkId);
    if (!framework) return apiError("Not found", 404);

    const mappedCount = await getMappedControlCountForFramework(frameworkId);
    if (mappedCount > 0) {
      return apiError(
        `Framework has ${mappedCount} mapped control(s). Unmap them before deleting.`,
        409,
      );
    }

    const { deleted, removedAttachmentKeys } =
      await deleteFrameworkWithResponsibilityCleanup(frameworkId);
    if (!deleted) {
      const currentMappedCount =
        await getMappedControlCountForFramework(frameworkId);
      if (currentMappedCount > 0) {
        return apiError(
          `Framework has ${currentMappedCount} mapped control(s). Unmap them before deleting.`,
          409,
        );
      }
      return apiError("Not found", 404);
    }

    for (const storageKey of removedAttachmentKeys) {
      try {
        await storage.delete(storageKey);
      } catch (error: unknown) {
        console.error(
          "[api] failed to delete stale responsibility attachment",
          error instanceof Error ? error.message : String(error),
        );
      }
    }

    await logApiAudit(
      auth,
      AUDIT_ACTIONS.DELETE_FRAMEWORK,
      "Framework",
      frameworkId,
      undefined,
      framework.name,
    );
    return new Response(null, { status: 204 });
  });
}
