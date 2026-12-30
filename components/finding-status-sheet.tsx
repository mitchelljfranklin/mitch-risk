"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Save } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { InfoCallout } from "@/components/info-callout";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { usePreservedFormSubmit } from "@/hooks/use-preserved-form-submit";
import {
  updateFindingStatusAction,
  type FindingStatusResult,
} from "@/lib/actions/findings";
import { FINDING_STATUSES, SEVERITY_STYLES } from "@/lib/schemas/assessment";
import { FINDING_RESOLUTION_NOTE_MAX_LENGTH } from "@/lib/schemas/findings";

const initialState: FindingStatusResult = undefined;

export function FindingStatusSheet({
  findingId,
  title,
  vendorName,
  assessmentTitle,
  currentStatus,
  currentNote,
  severity,
}: {
  findingId: string;
  title: string;
  vendorName: string;
  assessmentTitle: string;
  currentStatus: string;
  currentNote: string;
  severity: string;
}) {
  const translations = useTranslations("Assessments.detail.findingStatus");
  const commonTranslations = useTranslations("Common");
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState(currentStatus);
  const [state, formAction, isPending] = useActionState(
    updateFindingStatusAction,
    initialState,
  );
  const handleSubmit = usePreservedFormSubmit(formAction);
  useActionFeedback(state, () => setOpen(false));

  function closeSheet() {
    setStatus(currentStatus);
    setOpen(false);
  }

  const formId = `finding-status-form-${findingId}`;
  const severityLabel = commonTranslations.has(`tiers.${severity}`)
    ? commonTranslations(`tiers.${severity}`)
    : severity;
  const noteLabel =
    status === "RISK_ACCEPTED"
      ? translations("riskAcceptanceLabel")
      : translations("remediationNoteLabel");

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label={`${translations("updateTrigger")}: ${title}`}
        onClick={() => {
          setStatus(currentStatus);
          setOpen(true);
        }}
      >
        {translations("updateTrigger")}
      </Button>
      <Sheet
        open={open}
        onOpenChange={(nextOpen) => {
          if (nextOpen) {
            setOpen(true);
          } else {
            closeSheet();
          }
        }}
      >
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <div className="flex items-start justify-between gap-3 pe-8">
              <div className="min-w-0 flex-1">
                <SheetTitle>{translations("sheetTitle")}</SheetTitle>
                <SheetDescription>
                  {translations("sheetDescription", {
                    title,
                    vendor: vendorName,
                    assessment: assessmentTitle,
                  })}
                </SheetDescription>
              </div>
              <Badge
                variant="secondary"
                className={SEVERITY_STYLES[severity] ?? ""}
              >
                {severityLabel}
              </Badge>
            </div>
          </SheetHeader>
          <form
            key={`${currentStatus}:${currentNote}`}
            id={formId}
            onSubmit={handleSubmit}
            className="flex flex-1 flex-col gap-4 px-4"
          >
            <input type="hidden" name="findingId" value={findingId} />
            <FormField
              label={translations("statusLabel")}
              htmlFor={`finding-status-${findingId}`}
            >
              {(controlProps) => (
                <Select name="status" value={status} onValueChange={setStatus}>
                  <SelectTrigger id={controlProps.id} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {FINDING_STATUSES.map((status) => (
                      <SelectItem key={status} value={status}>
                        {commonTranslations.has(`findingStatuses.${status}`)
                          ? commonTranslations(`findingStatuses.${status}`)
                          : status}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </FormField>
            <FormField
              label={noteLabel}
              htmlFor={`finding-note-${findingId}`}
              helpText={translations("sheetHint")}
            >
              <Textarea
                id={`finding-note-${findingId}`}
                name="resolutionNote"
                defaultValue={currentNote}
                rows={4}
                maxLength={FINDING_RESOLUTION_NOTE_MAX_LENGTH}
                placeholder={translations("resolutionNotePlaceholder")}
              />
            </FormField>
            <InfoCallout
              tone="neutral"
              title={translations("whatChangesTitle")}
            >
              {translations("whatChangesBody")}
            </InfoCallout>
          </form>
          <SheetFooter className="flex-row flex-wrap justify-end px-4">
            <Button
              type="button"
              variant="outline"
              onClick={closeSheet}
              disabled={isPending}
            >
              {commonTranslations("cancel")}
            </Button>
            <Button type="submit" form={formId} disabled={isPending}>
              <Save aria-hidden="true" className="size-4" />
              {isPending ? translations("saving") : translations("saveStatus")}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </>
  );
}
