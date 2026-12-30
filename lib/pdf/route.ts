import { authResultHasPermission, type AuthResult } from "@/lib/api-auth";
import { authenticateRequestSafe } from "@/lib/api-auth-safe";
import { RateLimitedError, rateLimitedResponse } from "@/lib/api-errors";
import { apiError, runApiHandler } from "@/lib/api-response";
import { type Permission } from "@/lib/permissions";
import { rateLimitWithRetryAfter } from "@/lib/rate-limit";

const PDF_REPORTS_PER_MIN = 10;

function sanitizeFilename(filename: string): string {
  return filename.replace(/[^A-Za-z0-9._-]/g, "_");
}

export async function servePdfReport(
  request: Request,
  options: {
    permissions: readonly Permission[];
    filename: string;
    label: string;
    validate?: (request: Request) => Response | null;
    generate: (auth: AuthResult) => Promise<Buffer | null>;
  },
): Promise<Response> {
  return runApiHandler(async () => {
    try {
      const auth = await authenticateRequestSafe(request);
      if (auth instanceof Response) return auth;

      for (const permission of options.permissions) {
        if (!authResultHasPermission(auth, permission)) {
          return apiError("Forbidden", 403);
        }
      }

      const rateLimitKey = auth.apiKeyId ?? auth.userId ?? "api";
      const limit = rateLimitWithRetryAfter(
        "pdf-report",
        rateLimitKey,
        PDF_REPORTS_PER_MIN,
      );
      if (!limit.allowed) {
        return rateLimitedResponse(
          new RateLimitedError(limit.retryAfterSeconds),
        );
      }

      const validationError = options.validate?.(request);
      if (validationError) return validationError;

      const pdfBuffer = await options.generate(auth);
      if (!pdfBuffer) {
        return apiError("Not found", 404);
      }
      return new Response(new Uint8Array(pdfBuffer), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${sanitizeFilename(options.filename)}"`,
          "Cache-Control": "private, no-store",
        },
      });
    } catch (error) {
      console.error(
        `${options.label} generation failed:`,
        error instanceof Error ? error.message : String(error),
      );
      return apiError("Failed to generate report", 500);
    }
  });
}
