"use client";

import { startTransition, type FormEvent } from "react";

export function usePreservedFormSubmit(
  formAction: (formData: FormData) => void,
): (event: FormEvent<HTMLFormElement>) => void {
  return (event) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  };
}
