import {
  type AssessmentListRecord,
  type AssessmentProgress,
} from "@/lib/db/assessments";

export type AssessmentRow = {
  id: string;
  title: string;
  status: string;
  progress: number;
  score: number | null;
  dueDate: string | null;
  vendorId: string;
  vendorName: string;
  vendorTier: string | null;
  templateName: string | null;
  templateVersion: number | null;
  questionCount: number;
};

export function toAssessmentRows(
  assessments: AssessmentListRecord[],
  progressByAssessment: Map<string, AssessmentProgress>,
): AssessmentRow[] {
  return assessments.map((assessment) => ({
    id: assessment.id,
    title: assessment.title,
    status: assessment.status,
    progress: progressByAssessment.get(assessment.id)?.percent ?? 0,
    score: assessment.score,
    dueDate: assessment.dueDate?.toISOString() ?? null,
    vendorId: assessment.vendorId,
    vendorName: assessment.vendor.name,
    vendorTier: assessment.vendor.tier,
    templateName: assessment.template?.name ?? null,
    templateVersion: assessment.template?.version ?? null,
    questionCount: assessment._count.questions,
  }));
}
