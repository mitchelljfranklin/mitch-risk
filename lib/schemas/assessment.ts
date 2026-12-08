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

// Severity is a risk indicator, so it may use the RAG palette (per AGENTS).
export const SEVERITY_STYLES: Record<string, string> = {
  CRITICAL: "bg-[var(--rag-red)] text-white",
  HIGH: "bg-[var(--rag-amber)] text-black",
  MEDIUM: "bg-[var(--rag-amber)]/70 text-black",
  LOW: "bg-muted text-muted-foreground",
};

export const SEVERITY_ACCENT: Record<string, string> = {
  CRITICAL: "border-l-4 border-l-destructive",
  HIGH: "border-l-4 border-l-[var(--rag-amber)]",
  MEDIUM: "border-l-4 border-l-yellow-500",
  LOW: "border-l-4 border-l-muted-foreground",
};

// Semantic Tailwind classes per status (chrome only — never the RAG palette).
export const ASSESSMENT_STATUS_STYLES: Record<string, string> = {
  DRAFT: "bg-muted text-foreground",
  SENT: "bg-warning/10 text-foreground",
  IN_PROGRESS: "bg-primary/10 text-foreground",
  SUBMITTED: "bg-primary/10 text-foreground",
  UNDER_REVIEW: "bg-muted text-foreground",
  COMPLETED: "bg-success/10 text-foreground",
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
