"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

import { useFormToast } from "@/hooks/use-form-toast";
import {
  type ActionFeedbackState,
  shouldRefreshActionFeedback,
} from "@/lib/action-feedback";

// Shows the action's toast and refreshes server data on success or flagged
// partial-success results that still changed persisted state. Actions that
// feed a useActionState result should prefer to let this hook handle the
// refresh rather than calling revalidatePath for the current route — doing both
// causes a redundant double-refresh. Sonner toasts render via portal and
// survive route refetches, so the double-refresh is harmless, just wasteful.
// When an action is also called from non-useActionState contexts (API routes,
// cron), calling revalidatePath in the action is fine.
export function useActionFeedback(
  state: ActionFeedbackState,
  onSuccess?: (state: ActionFeedbackState) => void,
) {
  useFormToast(state);
  const router = useRouter();
  const onSuccessRef = useRef(onSuccess);

  useEffect(() => {
    onSuccessRef.current = onSuccess;
  }, [onSuccess]);

  useEffect(() => {
    if (!shouldRefreshActionFeedback(state)) {
      return;
    }
    if (state?.ok) {
      onSuccessRef.current?.(state);
    }
    router.refresh();
  }, [state, router]);
}
