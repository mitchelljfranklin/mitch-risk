import { authResultHasPermission } from "@/lib/api-auth";
import { authenticateRequestSafe } from "@/lib/api-auth-safe";
import { apiError, runApiHandler } from "@/lib/api-response";
import { PERMISSIONS } from "@/lib/permissions";
import { getTemplateForBuilder } from "@/lib/db/templates";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ templateId: string }> },
) {
  return runApiHandler(async () => {
    const auth = await authenticateRequestSafe(request);
    if (auth instanceof Response) return auth;
    if (!authResultHasPermission(auth, PERMISSIONS.TEMPLATES_VIEW)) {
      return apiError("Forbidden", 403);
    }

    const { templateId } = await params;
    const template = await getTemplateForBuilder(templateId);
    if (!template) {
      return apiError("Not found", 404);
    }

    const json = {
      name: template.name,
      description: template.description,
      sections: template.sections.map((section) => ({
        title: section.title,
        questions: section.questions.map((question) => ({
          id: question.id,
          text: question.text,
          helpText: question.helpText,
          type: question.type,
          riskWeight: question.riskWeight,
          required: question.required,
          options: question.options,
          expectedAnswer: question.expectedAnswer,
          conditionalLogic: question.conditionalLogic,
          controlCodes: question.controls.map((qc) => qc.control.code),
        })),
      })),
    };

    const filename = `${template.name}.json`;
    const fallbackFilename = filename.replace(/[^A-Za-z0-9._-]/g, "_");
    return Response.json(json, {
      headers: {
        "Content-Disposition": `attachment; filename="${fallbackFilename}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
        "Cache-Control": "private, no-store",
      },
    });
  });
}
