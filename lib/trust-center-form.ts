import type { TrustCenterActionState } from "@/lib/actions/trust-center";

export function trustCenterFieldError(
  state: TrustCenterActionState,
  field: string,
): string | undefined {
  if (!state || state.ok || state.field !== field) {
    return undefined;
  }
  return state.message;
}
