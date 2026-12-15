import { isValidIsoDateString } from "@/lib/utils";

export function parseFilterDate(value: string | undefined): Date | undefined {
  if (!value) {
    return undefined;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }
  if (isValidIsoDateString(trimmed)) {
    return new Date(trimmed);
  }
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(trimmed)) {
    return undefined;
  }
  if (!isValidIsoDateString(trimmed.slice(0, 10))) {
    return undefined;
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}
