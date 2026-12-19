"use client";

import { useRef } from "react";
import { useTranslations } from "next-intl";

import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { toggleSharedResponsibilityAction } from "@/lib/actions/frameworks";

export function SharedResponsibilityToggle({
  controlId,
  frameworkId,
  defaultValue,
  controlLabel,
}: {
  controlId: string;
  frameworkId: string;
  defaultValue: boolean;
  controlLabel: string;
}) {
  const translations = useTranslations("Frameworks");
  const formRef = useRef<HTMLFormElement>(null);

  return (
    <form
      ref={formRef}
      action={toggleSharedResponsibilityAction}
      className="flex shrink-0 items-center gap-1.5"
    >
      <input type="hidden" name="controlId" value={controlId} />
      <input type="hidden" name="frameworkId" value={frameworkId} />
      <input
        type="hidden"
        name="isShared"
        value={defaultValue ? "false" : "true"}
      />
      <Checkbox
        id={`shared-${controlId}`}
        key={String(defaultValue)}
        name="sharedCheckbox"
        aria-label={`${translations("shared")}: ${controlLabel}`}
        defaultChecked={defaultValue}
        className="h-4 w-4 cursor-pointer"
        onCheckedChange={() => {
          formRef.current?.requestSubmit();
        }}
      />
      <Label
        htmlFor={`shared-${controlId}`}
        className="text-muted-foreground cursor-pointer text-xs font-normal whitespace-nowrap"
      >
        {translations("shared")}
      </Label>
    </form>
  );
}
