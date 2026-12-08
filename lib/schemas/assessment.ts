import { z } from "zod";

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

export const ASSESSMENT_STATUS_LABELS: Record<string, string> = {
  DRAFT: "Draft",
  SENT: "Awaiting vendor",
  IN_PROGRESS: "In progress",
  SUBMITTED: "Submitted",
  UNDER_REVIEW: "Under review",
  COMPLETED: "Completed",
};

export const FINDING_STATUSES = [
  "OPEN",
  "REMEDIATED",
  "RISK_ACCEPTED",
] as const;

export const FINDING_STATUS_LABELS: Record<string, string> = {
  OPEN: "Open",
  REMEDIATED: "Remediated",
  RISK_ACCEPTED: "Risk accepted",
};

export const FINDING_STATUS_STYLES: Record<string, string> = {
  OPEN: "bg-destructive text-white",
  REMEDIATED: "bg-success text-success-foreground",
  RISK_ACCEPTED: "bg-secondary text-secondary-foreground",
};

// Severity is a risk indicator, so it may use the fixed four-colour RAG palette.
// Low is the neutral tier; the green RAG value is used by its bar/accent.
export const SEVERITY_STYLES: Record<string, string> = {
  CRITICAL: "bg-[var(--rag-red)]/10 text-[var(--rag-red)]",
  HIGH: "bg-[var(--rag-amber)]/10 text-[var(--rag-amber)]",
  MEDIUM: "bg-[var(--rag-blue)]/10 text-[var(--rag-blue)]",
  LOW: "bg-muted text-muted-foreground",
};

export const SEVERITY_ACCENT: Record<string, string> = {
  CRITICAL: "border-l-4 border-l-[var(--rag-red)]",
  HIGH: "border-l-4 border-l-[var(--rag-amber)]",
  MEDIUM: "border-l-4 border-l-[var(--rag-blue)]",
  LOW: "border-l-4 border-l-[var(--rag-green)]",
};

// Semantic Tailwind classes per status (chrome only — never the RAG palette).
export const ASSESSMENT_STATUS_STYLES: Record<string, string> = {
  DRAFT: "bg-muted text-muted-foreground",
  SENT: "bg-warning/10 text-warning",
  IN_PROGRESS: "bg-primary/10 text-primary",
  SUBMITTED: "bg-info/10 text-info",
  UNDER_REVIEW: "bg-muted text-muted-foreground",
  COMPLETED: "bg-success/10 text-success",
};

export function isAssessmentOverdue(
  dueDate: Date | string | null | undefined,
  status: string,
): boolean {
  if (!dueDate) return false;
  if (status !== "SENT" && status !== "IN_PROGRESS") return false;
  const due = dueDate instanceof Date ? dueDate : new Date(dueDate);
  return due.getTime() < Date.now();
}
