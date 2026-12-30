import { authenticateRequest, authResultHasPermission } from "@/lib/api-auth";
import { apiError, runApiHandler } from "@/lib/api-response";
import { PERMISSIONS } from "@/lib/permissions";
import { getAssessment } from "@/lib/db/assessments";
import { listSharedResponsibilityControlIds } from "@/lib/db/frameworks";
import { computeVisibleQuestionIds } from "@/lib/portal";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ assessmentId: string }> },
) {
  return runApiHandler(async () => {
    const auth = await authenticateRequest(request);
    if (!auth) return apiError("Unauthorized", 401);
    if (!authResultHasPermission(auth, PERMISSIONS.ASSESSMENTS_VIEW))
      return apiError("Forbidden", 403);

    const { assessmentId } = await params;
    const assessment = await getAssessment(assessmentId);
    if (!assessment) return apiError("Not found", 404);

    const visibleQuestionIds = computeVisibleQuestionIds(
      assessment.questions,
      assessment.responses,
    );
    const visibleQuestions = assessment.questions.filter((question) =>
      visibleQuestionIds.has(question.id),
    );
    const allControlIds = [
      ...new Set(visibleQuestions.flatMap((question) => question.controlIds)),
    ];
    const sharedControlIdList =
      await listSharedResponsibilityControlIds(allControlIds);
    const sharedControlIds = new Set(sharedControlIdList);

    return Response.json({
      id: assessment.id,
      title: assessment.title,
      status: assessment.status,
      score: assessment.score,
      dueDate: assessment.dueDate,
      sentAt: assessment.sentAt,
      submittedAt: assessment.submittedAt,
      completedAt: assessment.completedAt,
      createdAt: assessment.createdAt,
      recurrence: assessment.recurrence,
      nextRunAt: assessment.nextRunAt,
      vendor: {
        id: assessment.vendor.id,
        name: assessment.vendor.name,
        contactName: assessment.vendor.contactName,
        contactEmail: assessment.vendor.contactEmail,
        tier: assessment.vendor.tier,
      },
      template: assessment.template
        ? {
            name: assessment.template.name,
            version: assessment.template.version,
          }
        : null,
      reviewer: assessment.reviewer
        ? {
            id: assessment.reviewer.id,
            name: assessment.reviewer.name,
            email: assessment.reviewer.email,
          }
        : null,
      questions: visibleQuestions.map((question) => {
        const response = assessment.responses.find(
          (item) => item.assessmentQuestionId === question.id,
        );
        return {
          id: question.id,
          sectionTitle: question.sectionTitle,
          text: question.text,
          helpText: question.helpText,
          type: question.type,
          riskWeight: question.riskWeight,
          required: question.required,
          expectedAnswer: question.expectedAnswer,
          options: question.options,
          conditionalLogic: question.conditionalLogic,
          order: question.order,
          controlIds: question.controlIds,
          sharedControlIds: question.controlIds.filter((controlId) =>
            sharedControlIds.has(controlId),
          ),
          response: response
            ? {
                value: response.value,
                isNotApplicable: response.isNotApplicable,
                isCompliant: response.isCompliant,
                weightedScore: response.weightedScore,
                maxScore: response.maxScore,
                review: response.review
                  ? {
                      decision: response.review.decision,
                      note: response.review.note,
                      reviewer: response.review.reviewer
                        ? {
                            name: response.review.reviewer.name,
                            email: response.review.reviewer.email,
                          }
                        : null,
                    }
                  : null,
              }
            : null,
        };
      }),
      evidence: assessment.evidence
        .filter(
          (item) =>
            !item.assessmentQuestionId ||
            visibleQuestionIds.has(item.assessmentQuestionId),
        )
        .map((item) => ({
          id: item.id,
          assessmentQuestionId: item.assessmentQuestionId,
          fileName: item.fileName,
          mimeType: item.mimeType,
          sizeBytes: item.sizeBytes,
          note: item.note,
          createdAt: item.createdAt,
        })),
      findings: assessment.findings.map((finding) => ({
        id: finding.id,
        title: finding.title,
        description: finding.description,
        severity: finding.severity,
        status: finding.status,
        controlCodes: finding.controlCodes,
        resolutionNote: finding.resolutionNote,
        resolvedAt: finding.resolvedAt,
        resolvedByName: finding.resolvedBy?.name ?? null,
        createdAt: finding.createdAt,
      })),
      comments: assessment.comments
        .filter(
          (comment) =>
            !comment.parentId &&
            (!comment.assessmentQuestionId ||
              visibleQuestionIds.has(comment.assessmentQuestionId)),
        )
        .map((comment) => ({
          id: comment.id,
          assessmentQuestionId: comment.assessmentQuestionId,
          parentId: comment.parentId,
          authorType: comment.authorType,
          authorName: comment.authorName,
          body: comment.body,
          visibility: comment.visibility,
          createdAt: comment.createdAt,
          replies: comment.replies
            .filter(
              (response) =>
                !response.assessmentQuestionId ||
                visibleQuestionIds.has(response.assessmentQuestionId),
            )
            .map((response) => ({
              id: response.id,
              assessmentQuestionId: response.assessmentQuestionId,
              parentId: response.parentId,
              authorType: response.authorType,
              authorName: response.authorName,
              body: response.body,
              visibility: response.visibility,
              createdAt: response.createdAt,
            })),
        })),
    });
  });
}
