import { ASSESSMENT_STATUS_LABELS } from "@/lib/schemas/assessment";
import { csvEscape } from "@/lib/utils";

export const RECURRENCE_LABELS: Record<string, string> = {
  NONE: "None",
  QUARTERLY: "Quarterly",
  ANNUAL: "Annual",
};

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
  recurrence: string | null;
  nextRunAt: string | null;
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
  "recurrence",
  "nextRunAt",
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
      row.recurrence
        ? (RECURRENCE_LABELS[row.recurrence] ?? row.recurrence)
        : "",
      row.nextRunAt ?? "",
    ]
      .map(csvEscape)
      .join(","),
  );

  return [HEADERS.map(csvEscape).join(","), ...dataRows].join("\n");
}
