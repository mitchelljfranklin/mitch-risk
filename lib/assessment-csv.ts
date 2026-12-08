import { ASSESSMENT_STATUS_LABELS } from "@/lib/schemas/assessment";
import { csvEscape } from "@/lib/utils";

export type AssessmentCsvRow = {
  id: string;
  title: string;
  vendorName: string;
  vendorTier: string | null;
  status: string;
  progressPercent: number;
  score: number | null;
  dueDate: string | null;
  templateName: string | null;
  templateVersion: number | null;
  reviewerName: string | null;
};

const HEADERS = [
  "id",
  "title",
  "vendor",
  "vendorTier",
  "status",
  "progressPercent",
  "scorePercent",
  "dueDate",
  "template",
  "templateVersion",
  "reviewer",
];

export function buildAssessmentCsv(rows: AssessmentCsvRow[]): string {
  const dataRows = rows.map((row) =>
    [
      row.id,
      row.title,
      row.vendorName,
      row.vendorTier ?? "",
      ASSESSMENT_STATUS_LABELS[row.status] ?? row.status,
      String(row.progressPercent),
      row.score === null ? "" : String(Math.round(row.score * 100)),
      row.dueDate ?? "",
      row.templateName ?? "",
      row.templateVersion === null ? "" : String(row.templateVersion),
      row.reviewerName ?? "",
    ]
      .map(csvEscape)
      .join(","),
  );

  return [HEADERS.map(csvEscape).join(","), ...dataRows].join("\n");
}
