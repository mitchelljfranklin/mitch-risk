"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Save } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InfoCallout } from "@/components/info-callout";
import { Label } from "@/components/ui/label";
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
import {
  updateFindingStatusAction,
  type FindingStatusResult,
} from "@/lib/actions/findings";
import { FINDING_STATUSES, SEVERITY_STYLES } from "@/lib/schemas/assessment";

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
            id={formId}
            action={formAction}
            className="flex flex-1 flex-col gap-4 px-4"
          >
            <input type="hidden" name="findingId" value={findingId} />
            <div className="grid gap-2">
              <Label htmlFor={`finding-status-${findingId}`}>
                {translations("statusLabel")}
              </Label>
              <Select name="status" value={status} onValueChange={setStatus}>
                <SelectTrigger
                  id={`finding-status-${findingId}`}
                  className="w-full"
                >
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
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`finding-note-${findingId}`}>{noteLabel}</Label>
              <Textarea
                id={`finding-note-${findingId}`}
                name="resolutionNote"
                defaultValue={currentNote}
                rows={4}
                placeholder={translations("resolutionNotePlaceholder")}
              />
              <p className="text-muted-foreground text-xs">
                {translations("sheetHint")}
              </p>
            </div>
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
