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

type AssessmentRowSource = {
  id: string;
  title: string;
  status: string;
  score: number | null;
  dueDate: Date | null;
  vendorId: string;
  vendor: { name: string; tier: string | null };
  template: { name: string; version: number } | null;
  _count: { questions: number };
};

export function toAssessmentRows(
  assessments: AssessmentRowSource[],
  progressByAssessment: Map<string, { percent: number }>,
  options: { includeVendorTier?: boolean } = {},
): AssessmentRow[] {
  const includeVendorTier = options.includeVendorTier ?? true;
  return assessments.map((assessment) => ({
    id: assessment.id,
    title: assessment.title,
    status: assessment.status,
    progress: progressByAssessment.get(assessment.id)?.percent ?? 0,
    score: assessment.score,
    dueDate: assessment.dueDate?.toISOString() ?? null,
    vendorId: assessment.vendorId,
    vendorName: assessment.vendor.name,
    vendorTier: includeVendorTier ? assessment.vendor.tier : null,
    templateName: assessment.template?.name ?? null,
    templateVersion: assessment.template?.version ?? null,
    questionCount: assessment._count.questions,
  }));
}
