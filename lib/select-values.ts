export const UNSPECIFIED_SELECT_VALUE = "__unspecified__";
export const UNASSIGNED_SELECT_VALUE = "__unassigned__";

export function normalizeOptionalSelectValue(
  value: string,
  sentinel: string,
): string {
  return value === sentinel ? "" : value;
}
