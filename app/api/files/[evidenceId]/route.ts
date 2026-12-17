import { authResultHasPermission } from "@/lib/api-auth";
import { authenticateRequestSafe } from "@/lib/api-auth-safe";
import { apiError } from "@/lib/api-response";
import { PERMISSIONS } from "@/lib/permissions";
import { getEvidence } from "@/lib/db/assessments";
import { buildEvidenceFileResponse } from "@/lib/evidence-file";
import { storage } from "@/lib/storage";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ evidenceId: string }> },
) {
  const auth = await authenticateRequestSafe(request);
  if (auth instanceof Response) return auth;
  if (!authResultHasPermission(auth, PERMISSIONS.ASSESSMENTS_VIEW)) {
    return apiError("Forbidden", 403);
  }

  const { evidenceId } = await params;
  const evidence = await getEvidence(evidenceId);
  if (!evidence) {
    return new Response("Not found", { status: 404 });
  }

  let data: Buffer;
  try {
    data = await storage.read(evidence.storageKey);
  } catch (error) {
    console.error(
      `Error reading evidence file ${evidenceId}:`,
      error instanceof Error ? error.message : String(error),
    );
    return new Response("File not found", { status: 404 });
  }

  return buildEvidenceFileResponse({ request, evidence, data });
}
