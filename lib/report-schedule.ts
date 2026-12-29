import { z } from "zod";

import { type BoardPackSettings } from "@/lib/settings/schema";

const EMAIL_SCHEMA = z.email();

export function parseEmailList(value: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of value.split(/[;,\n]+/)) {
    const email = part.trim();
    if (!email) continue;
    const key = email.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(email);
  }
  return result;
}

export function invalidEmailList(emails: readonly string[]): string[] {
  return emails.filter((email) => !EMAIL_SCHEMA.safeParse(email).success);
}

export function isBoardPackDue(
  settings: BoardPackSettings,
  now: Date,
  lastSentOn: string,
): boolean {
  if (!settings.enabled) return false;
  if (parseEmailList(settings.recipients).length === 0) return false;
  const today = now.toISOString().slice(0, 10);
  if (lastSentOn === today) return false;
  if (settings.frequency === "weekly") {
    return now.getUTCDay() === settings.dayOfWeek;
  }
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const effectiveDay = Math.min(settings.dayOfMonth, daysInMonth);
  return now.getUTCDate() === effectiveDay;
}
