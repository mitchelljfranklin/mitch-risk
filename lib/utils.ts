import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

import {
  DEFAULT_RAG_THRESHOLDS,
  type RagThresholds,
} from "@/lib/dashboard-insights";

export const EMPTY_VALUE = "—";

export function getField(
  formData: FormData | null | undefined,
  key: string,
): string {
  if (!formData || typeof formData.get !== "function") {
    return "";
  }
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Shared calendar-day validator for YYYY-MM-DD inputs. Rejects rollovers
// like 2026-02-31 that JavaScript's Date parser silently normalises - used
// by every form that stores a date-only field as a UTC-midnight instant.
export function isValidIsoDateString(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number) as [
    number,
    number,
    number,
  ];
  const asUtc = new Date(Date.UTC(year, month - 1, day));
  return (
    asUtc.getUTCFullYear() === year &&
    asUtc.getUTCMonth() === month - 1 &&
    asUtc.getUTCDate() === day
  );
}

export function formatPercent(ratio: number, fractionDigits = 0): string {
  const clamped = Math.max(0, Math.min(1, ratio));
  return `${(clamped * 100).toFixed(fractionDigits)}%`;
}

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
});

// For true calendar-day values (due dates, expiry dates, renewal dates),
// which are stored as UTC-midnight instants. Rendering them through the
// runtime-local formatter shifted them a day for anyone west of UTC.
const utcDateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function formatDate(value: Date | string | number): string {
  const date = value instanceof Date ? value : new Date(value);
  return dateFormatter.format(date);
}

export function formatDateUtc(value: Date | string | number): string {
  const date = value instanceof Date ? value : new Date(value);
  return utcDateFormatter.format(date);
}

export function formatResponseValue(value: unknown): string {
  if (value === null || value === undefined) return EMPTY_VALUE;
  if (typeof value === "string") return value.length > 0 ? value : EMPTY_VALUE;
  if (Array.isArray(value)) return value.join(", ");
  return String(value);
}

export const CSV_BOM = "\uFEFF";

export function csvEscape(value: unknown): string {
  const text = String(value ?? "");
  const guarded =
    typeof value === "string" && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${guarded.replaceAll('"', '""')}"`;
}

/**
 * Tailwind text-colour class for a 0–1 compliance score using the RAG palette.
 * RAG tokens are reserved for score/compliance indicators (not UI chrome).
 */
export type ScoreThresholds = RagThresholds;

const RAG_SCORE_CLASSES = {
  green: {
    text: "text-[var(--rag-green-text)]",
    indicator: "text-[var(--rag-green)]",
    progress: "bg-[var(--rag-green)]",
    tint: "bg-[var(--rag-green)]/10 text-[var(--rag-green-text)]",
  },
  amber: {
    text: "text-[var(--rag-amber-text)]",
    indicator: "text-[var(--rag-amber)]",
    progress: "bg-[var(--rag-amber)]",
    tint: "bg-[var(--rag-amber)]/10 text-[var(--rag-amber-text)]",
  },
  red: {
    text: "text-[var(--rag-red-text)]",
    indicator: "text-[var(--rag-red)]",
    progress: "bg-[var(--rag-red)]",
    tint: "bg-[var(--rag-red)]/10 text-[var(--rag-red-text)]",
  },
} as const;

function resolveRagBand(
  score: number | null | undefined,
  thresholds: ScoreThresholds,
): keyof typeof RAG_SCORE_CLASSES | null {
  if (typeof score !== "number" || !Number.isFinite(score)) {
    return null;
  }
  if (score >= thresholds.green) return "green";
  if (score >= thresholds.amber) return "amber";
  return "red";
}

export function ragTextClass(
  score: number | null | undefined,
  thresholds: ScoreThresholds = DEFAULT_RAG_THRESHOLDS,
): string {
  const band = resolveRagBand(score, thresholds);
  return band ? RAG_SCORE_CLASSES[band].text : "text-muted-foreground";
}

export function ragIndicatorClass(
  score: number | null | undefined,
  thresholds: ScoreThresholds = DEFAULT_RAG_THRESHOLDS,
): string {
  const band = resolveRagBand(score, thresholds);
  return band ? RAG_SCORE_CLASSES[band].indicator : "text-muted-foreground";
}

export function ragProgressClass(
  ratio: number | null | undefined,
  thresholds: ScoreThresholds = DEFAULT_RAG_THRESHOLDS,
): string {
  const band = resolveRagBand(ratio, thresholds);
  return band ? RAG_SCORE_CLASSES[band].progress : "bg-muted";
}

export function ragTintClass(
  score: number | null | undefined,
  thresholds: ScoreThresholds = DEFAULT_RAG_THRESHOLDS,
): string {
  const band = resolveRagBand(score, thresholds);
  return band ? RAG_SCORE_CLASSES[band].tint : "bg-muted text-muted-foreground";
}
