import { z } from "zod";

import { utcDayStartOf } from "@/lib/calendar-dates";
import { isValidIsoDateString } from "@/lib/utils";

// Shared field-level rules so every entry point (create form, edit form,
// API) enforces identical bounds. The date rule also rejects rollovers like
// 2026-02-31 that JavaScript's Date parser silently normalises.

export const assessmentTitleSchema = z
  .string()
  .trim()
  .min(1, "Title is required")
  .max(200, "Title must be 200 characters or fewer");

export const assessmentDueDateSchema = z
  .string()
  .refine((value) => value === "" || isValidIsoDateString(value), {
    message: "Enter a valid due date",
  });

export const assessmentSchema = z.object({
  vendorId: z.string().trim().min(1, "Select a vendor"),
  title: assessmentTitleSchema,
  templateId: z.string().min(1, "Select a template"),
  dueDate: assessmentDueDateSchema.optional().default(""),
  reviewerId: z.string().optional().default(""),
});

export const selfAssessmentSchema = assessmentSchema.pick({
  title: true,
  templateId: true,
  dueDate: true,
});

export type AssessmentInput = Omit<
  z.infer<typeof assessmentSchema>,
  "vendorId"
>;

export type AssessmentValidationErrorKey =
  | "invalidInput"
  | "vendorRequired"
  | "titleRequired"
  | "titleTooLong"
  | "templateRequired"
  | "invalidDueDate";

export function assessmentValidationErrorKey(
  error: z.ZodError,
): AssessmentValidationErrorKey {
  const firstIssue = error.issues[0];
  if (!firstIssue) {
    return "invalidInput";
  }
  const field = firstIssue.path[0];
  if (field === "vendorId") {
    return "vendorRequired";
  }
  if (field === "title") {
    return firstIssue.code === "too_big" ? "titleTooLong" : "titleRequired";
  }
  if (field === "templateId") {
    return "templateRequired";
  }
  if (field === "dueDate") {
    return "invalidDueDate";
  }
  return "invalidInput";
}

export const updateAssessmentSchema = z.object({
  title: assessmentTitleSchema,
  dueDate: assessmentDueDateSchema,
});

export const ASSESSMENT_STATUSES = [
  "DRAFT",
  "SENT",
  "IN_PROGRESS",
  "SUBMITTED",
  "UNDER_REVIEW",
  "COMPLETED",
] as const;

export const ASSESSMENT_STATUS_LABELS: Record<string, string> = {
  DRAFT: "Draft",
  SENT: "Awaiting vendor",
  IN_PROGRESS: "In progress",
  SUBMITTED: "Submitted",
  UNDER_REVIEW: "Under review",
  COMPLETED: "Completed",
};

export const ASSESSMENT_SCOPES = ["all", "mine", "overdue"] as const;

export type AssessmentScope = (typeof ASSESSMENT_SCOPES)[number];

export const ASSESSMENT_SORTS = [
  "created",
  "created-asc",
  "due-asc",
  "due-desc",
  "score-asc",
  "score-desc",
  "vendor",
  "vendor-desc",
  "status",
  "status-desc",
] as const;

export type AssessmentSort = (typeof ASSESSMENT_SORTS)[number];

export const FINDING_STATUSES = [
  "OPEN",
  "REMEDIATED",
  "RISK_ACCEPTED",
] as const;

export const FINDING_SORTS = ["priority", "newest", "severity"] as const;

export type FindingSort = (typeof FINDING_SORTS)[number];

export const FINDING_STATUS_LABELS: Record<string, string> = {
  OPEN: "Open",
  REMEDIATED: "Remediated",
  RISK_ACCEPTED: "Risk accepted",
};

export const SEVERITY_LABELS: Record<string, string> = {
  CRITICAL: "Critical",
  HIGH: "High",
  MEDIUM: "Medium",
  LOW: "Low",
};

export const FINDING_STATUS_STYLES: Record<string, string> = {
  OPEN: "bg-muted text-muted-foreground",
  REMEDIATED: "bg-success/10 text-success-text",
  RISK_ACCEPTED: "bg-muted text-muted-foreground",
};

// Severity is a risk indicator, so it may use the fixed four-colour RAG palette.
// Low is the neutral tier; the green RAG value is used by its bar/accent.
export const SEVERITY_STYLES: Record<string, string> = {
  CRITICAL: "bg-[var(--rag-red)]/10 text-[var(--rag-red-text)]",
  HIGH: "bg-[var(--rag-amber)]/10 text-[var(--rag-amber-text)]",
  MEDIUM: "bg-[var(--rag-blue)]/10 text-[var(--rag-blue-text)]",
  LOW: "bg-muted text-muted-foreground",
};

export const SEVERITY_ACCENT: Record<string, string> = {
  CRITICAL: "[border-inline-start:4px_solid_var(--rag-red)]",
  HIGH: "[border-inline-start:4px_solid_var(--rag-amber)]",
  MEDIUM: "[border-inline-start:4px_solid_var(--rag-blue)]",
  LOW: "[border-inline-start:4px_solid_var(--rag-green)]",
};

// Semantic Tailwind classes per status (chrome only — never the RAG palette).
export const ASSESSMENT_STATUS_STYLES: Record<string, string> = {
  DRAFT: "bg-muted text-muted-foreground",
  SENT: "bg-warning/10 text-warning-text",
  IN_PROGRESS: "bg-primary/10 text-primary-text",
  SUBMITTED: "bg-info/10 text-info-text",
  UNDER_REVIEW: "bg-info/10 text-info-text",
  COMPLETED: "bg-success/10 text-success-text",
};

export const REVIEW_STATUS_STYLES: Record<string, string> = {
  APPROVED: "bg-success/10 text-success-text",
  CLARIFICATION_REQUESTED: "bg-info/10 text-info-text",
  PENDING: "bg-warning/10 text-warning-text",
  UNANSWERED: "bg-muted text-muted-foreground",
  NOT_APPLICABLE: "bg-muted text-muted-foreground",
};

export const ASSESSMENT_STATUS_TONES = {
  DRAFT: "muted",
  SENT: "warning",
  IN_PROGRESS: "accent",
  SUBMITTED: "info",
  UNDER_REVIEW: "info",
  COMPLETED: "success",
} as const;

export const SEVERITY_ICON_STYLES: Record<string, string> = {
  CRITICAL: "bg-[var(--rag-red)]/10 text-[var(--rag-red-text)]",
  HIGH: "bg-[var(--rag-amber)]/10 text-[var(--rag-amber-text)]",
  MEDIUM: "bg-[var(--rag-blue)]/10 text-[var(--rag-blue-text)]",
  LOW: "bg-[var(--rag-green)]/10 text-[var(--rag-green-text)]",
};

export function isAssessmentOverdue(
  dueDate: Date | string | null | undefined,
  status: string,
  now: Date = new Date(),
): boolean {
  if (!dueDate) return false;
  if (status !== "SENT" && status !== "IN_PROGRESS") return false;
  const due = dueDate instanceof Date ? dueDate : new Date(dueDate);
  return utcDayStartOf(due).getTime() < utcDayStartOf(now).getTime();
}
