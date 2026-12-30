export type ActionFeedbackState =
  | {
      ok?: boolean;
      message?: string;
      error?: string;
      warning?: boolean;
      refresh?: boolean;
    }
  | undefined;

export function shouldRefreshActionFeedback(
  state: ActionFeedbackState,
): boolean {
  return state?.ok === true || state?.refresh === true;
}
