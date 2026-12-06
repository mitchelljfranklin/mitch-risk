import { authResultHasPermission } from "@/lib/api-auth";
import { authenticateRequestSafe } from "@/lib/api-auth-safe";
import { apiError } from "@/lib/api-response";
import { PERMISSIONS } from "@/lib/permissions";
import { rateLimit } from "@/lib/rate-limit";
import { generatePortfolioPdf } from "@/lib/portfolio-report";

const PDF_REPORTS_PER_MIN = 10;

export async function GET(request: Request) {
  const auth = await authenticateRequestSafe(request);
  if (auth instanceof Response) return auth;
  if (!authResultHasPermission(auth, PERMISSIONS.VENDORS_VIEW)) {
    return apiError("Forbidden", 403);
  }

  const rateLimitKey = auth.userId ?? auth.apiKeyId ?? "api";
  if (!rateLimit("pdf-report", rateLimitKey, PDF_REPORTS_PER_MIN)) {
    return apiError("Too many requests", 429);
  }

  try {
    const pdfBuffer = await generatePortfolioPdf();
    const filename = `portfolio-report-${new Date().toISOString().slice(0, 10)}.pdf`;

    return new Response(new Uint8Array(pdfBuffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    console.error(
      "Portfolio report generation failed:",
      error instanceof Error ? error.message : String(error),
    );
    return new Response("Failed to generate report", { status: 500 });
  }
}
