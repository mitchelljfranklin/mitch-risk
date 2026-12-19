import type { TrustCenterActionState } from "@/lib/actions/trust-center";

export const TRUST_CENTER_DELETE_BUTTON_CLASSES =
  "text-destructive-text hover:bg-destructive/10 hover:text-destructive-text";

export function trustCenterFieldError(
  state: TrustCenterActionState,
  field: string,
): string | undefined {
  if (!state || state.ok || state.field !== field) {
    return undefined;
  }
  return state.message;
}

export function trustCenterDateToInput(value: Date | null): string {
  return value ? value.toISOString().slice(0, 10) : "";
}
