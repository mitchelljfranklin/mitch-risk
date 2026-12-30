"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Save } from "lucide-react";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { SectionCard } from "@/components/section-card";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { usePreservedFormSubmit } from "@/hooks/use-preserved-form-submit";
import { updateAssessmentAction } from "@/lib/actions/assessments";

type DraftEditorProps = {
  assessmentId: string;
  title: string;
  dueDate: string;
};

export function DraftEditor({
  assessmentId,
  title,
  dueDate,
}: DraftEditorProps) {
  const translations = useTranslations("Assessments.detail.draft");
  const [state, action, isPending] = useActionState(
    updateAssessmentAction,
    undefined,
  );
  const handleSubmit = usePreservedFormSubmit(action);
  useActionFeedback(state);

  return (
    <SectionCard title={translations("settingsTitle")}>
      <form
        key={`${title}\u0000${dueDate}`}
        onSubmit={handleSubmit}
        className="grid gap-4"
      >
        <input type="hidden" name="assessmentId" value={assessmentId} />
        <FormField label={translations("title")} htmlFor="draftTitle">
          <Input
            id="draftTitle"
            name="title"
            defaultValue={title}
            dir="auto"
            required
          />
        </FormField>
        <div className="flex items-end gap-3">
          <FormField label={translations("dueDate")} htmlFor="draftDueDate">
            <Input
              id="draftDueDate"
              name="dueDate"
              type="date"
              defaultValue={dueDate}
            />
          </FormField>
          <Button type="submit" variant="secondary" disabled={isPending}>
            <Save aria-hidden="true" className="size-4" />
            {isPending ? translations("saving") : translations("save")}
          </Button>
        </div>
      </form>
    </SectionCard>
  );
}
