"use client";

import { cloneElement, isValidElement, type ReactNode, useId } from "react";

import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

export type FormFieldControlProps = {
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: true;
};

type FormFieldProps = {
  label: ReactNode;
  htmlFor?: string;
  error?: string;
  helpText?: ReactNode;
  className?: string;
  children: ReactNode | ((controlProps: FormFieldControlProps) => ReactNode);
};

export function FormField({
  label,
  htmlFor,
  error,
  helpText,
  className,
  children,
}: FormFieldProps) {
  const generatedId = useId();
  const controlId = htmlFor ?? generatedId;
  const errorId = useId();
  const helpId = useId();
  const describedBy = [error ? errorId : null, helpText ? helpId : null]
    .filter(Boolean)
    .join(" ");
  const controlProps: FormFieldControlProps = {
    id: controlId,
    "aria-describedby": describedBy || undefined,
    "aria-invalid": error ? true : undefined,
  };

  let control: ReactNode;
  if (typeof children === "function") {
    control = children(controlProps);
  } else if (isValidElement<Partial<FormFieldControlProps>>(children)) {
    control = cloneElement(children, {
      id: children.props.id ?? controlId,
      "aria-describedby":
        children.props["aria-describedby"] ?? controlProps["aria-describedby"],
      "aria-invalid":
        children.props["aria-invalid"] ?? controlProps["aria-invalid"],
    });
  } else {
    control = children;
  }

  return (
    <div className={cn("grid gap-2", className)}>
      <Label htmlFor={controlId}>{label}</Label>
      {control}
      {helpText ? (
        <p id={helpId} className="text-muted-foreground text-xs">
          {helpText}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="text-destructive text-xs" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
