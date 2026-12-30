export type RawSearchParams = Record<string, string | string[] | undefined>;

export function firstSearchParam(
  value: string | string[] | undefined,
): string | undefined {
  if (Array.isArray(value)) {
    return typeof value[0] === "string" ? value[0] : undefined;
  }
  return typeof value === "string" ? value : undefined;
}

export function coerceSearchParams(
  params: RawSearchParams,
): Record<string, string | undefined> {
  const coerced: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(params)) {
    const first = firstSearchParam(value);
    if (first !== undefined) {
      coerced[key] = first;
    }
  }
  return coerced;
}
