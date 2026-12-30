import { runApiHandler } from "@/lib/api-response";
import { preflightPortalUpload, storePortalUpload } from "@/lib/portal-upload";
import { readFormDataWithinLimit } from "@/lib/request-body";
import { MULTIPART_OVERHEAD_BYTES } from "@/lib/upload-limits";

function uploadResponse(
  body: unknown,
  status: number,
  retryAfterSeconds?: number,
): Response {
  const headers: Record<string, string> = {
    "Cache-Control": "private, no-store",
    Vary: "Authorization, Cookie",
  };
  if (retryAfterSeconds !== undefined) {
    headers["Retry-After"] = String(retryAfterSeconds);
  }
  return Response.json(body, { status, headers });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  return runApiHandler(async () => {
    const { token } = await params;
    const preflight = await preflightPortalUpload(token, request.headers);
    if (!preflight.ok) {
      return uploadResponse(
        preflight.result,
        preflight.status,
        preflight.retryAfterSeconds,
      );
    }

    const maxBytes =
      preflight.maxUploadMb * 1024 * 1024 + MULTIPART_OVERHEAD_BYTES;
    const declaredLength = request.headers.get("content-length");
    if (declaredLength !== null) {
      const parsedLength = Number(declaredLength);
      if (!Number.isFinite(parsedLength) || parsedLength < 0) {
        return uploadResponse(
          { ok: false, error: preflight.translations("failed") },
          400,
        );
      }
      if (parsedLength > maxBytes) {
        return uploadResponse(
          {
            ok: false,
            error: preflight.translations("tooLarge", {
              max: preflight.maxUploadMb,
            }),
          },
          413,
        );
      }
    }

    const body = await readFormDataWithinLimit(request, maxBytes);
    if (!body.ok) {
      if (body.reason === "tooLarge") {
        return uploadResponse(
          {
            ok: false,
            error: preflight.translations("tooLarge", {
              max: preflight.maxUploadMb,
            }),
          },
          413,
        );
      }
      return uploadResponse(
        { ok: false, error: preflight.translations("noFile") },
        400,
      );
    }

    const result = await storePortalUpload({
      token,
      assessmentId: preflight.assessmentId,
      assessmentQuestionId: String(
        body.formData.get("assessmentQuestionId") ?? "",
      ),
      file: body.formData.get("file"),
      maxUploadMb: preflight.maxUploadMb,
      allowedExtensions: preflight.allowedExtensions,
      translations: preflight.translations,
    });
    if (!result.ok) {
      return uploadResponse({ ok: false, error: result.error }, result.status);
    }
    return uploadResponse(result, 200);
  });
}
