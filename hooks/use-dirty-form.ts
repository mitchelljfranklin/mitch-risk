"use client";

import { useState, type FormEvent } from "react";

import { usePreservedFormSubmit } from "@/hooks/use-preserved-form-submit";

type UseDirtyFormOptions<Values, State> = {
  serverValues: Values;
  state: State | undefined;
  formAction: (formData: FormData) => void;
  areEqual: (left: Values, right: Values) => boolean;
  isSuccessState: (state: State | undefined) => boolean;
  getCanonicalValues: (state: State | undefined) => Values | undefined;
};

export function useDirtyForm<Values, State>({
  serverValues,
  state,
  formAction,
  areEqual,
  isSuccessState,
  getCanonicalValues,
}: UseDirtyFormOptions<Values, State>) {
  const submitPreserved = usePreservedFormSubmit(formAction);
  const [values, setValues] = useState<Values>(serverValues);
  const [savedBaseline, setSavedBaseline] = useState<Values>(serverValues);
  const [lastServerValues, setLastServerValues] =
    useState<Values>(serverValues);
  const [submittedValues, setSubmittedValues] = useState<Values | null>(null);
  const [lastActionState, setLastActionState] = useState(state);

  // Adopt refreshed server props only when the form has no local edits
  // relative to the saved baseline, so edits made while a save is pending
  // (including reverting a field) are never overwritten.
  if (!areEqual(serverValues, lastServerValues)) {
    const hadLocalEdits = !areEqual(values, savedBaseline);
    setLastServerValues(serverValues);
    setSavedBaseline(serverValues);
    if (!hadLocalEdits) {
      setValues(serverValues);
    }
  }

  if (state !== lastActionState) {
    setLastActionState(state);
    if (isSuccessState(state)) {
      setSubmittedValues(null);
      const canonical = getCanonicalValues(state);
      if (canonical !== undefined) {
        const submitted = submittedValues;
        const matchesSubmitted =
          submitted !== null && areEqual(values, submitted);
        setSavedBaseline(canonical);
        if (matchesSubmitted) {
          setValues(canonical);
        }
      }
    } else if (state !== undefined) {
      setSubmittedValues(null);
    }
  }

  const isDirty = !areEqual(values, savedBaseline);

  function updateField<Field extends keyof Values>(
    field: Field,
    value: Values[Field],
  ) {
    setValues((previous) => ({
      ...previous,
      [field]: value,
    }));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    setSubmittedValues(values);
    submitPreserved(event);
  }

  function reset() {
    setValues(savedBaseline);
    setSubmittedValues(null);
  }

  return { values, updateField, isDirty, handleSubmit, reset };
}
