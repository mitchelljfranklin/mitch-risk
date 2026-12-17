"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Pencil, Save } from "lucide-react";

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
import { FINDING_STATUSES } from "@/lib/schemas/assessment";

const initialState: FindingStatusResult = undefined;

export function FindingStatusSheet({
  findingId,
  title,
  vendorName,
  assessmentTitle,
  currentStatus,
  currentNote,
}: {
  findingId: string;
  title: string;
  vendorName: string;
  assessmentTitle: string;
  currentStatus: string;
  currentNote: string;
}) {
  const translations = useTranslations("Assessments.detail.findingStatus");
  const commonTranslations = useTranslations("Common");
  const [open, setOpen] = useState(false);
  const [state, formAction, isPending] = useActionState(
    updateFindingStatusAction,
    initialState,
  );
  useActionFeedback(state, () => setOpen(false));

  const formId = `finding-status-form-${findingId}`;

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label={`${translations("updateTrigger")}: ${title}`}
        onClick={() => setOpen(true)}
      >
        <Pencil aria-hidden="true" className="size-3.5" />
        {translations("updateTrigger")}
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>{translations("sheetTitle")}</SheetTitle>
            <SheetDescription>
              {translations("sheetDescription", {
                title,
                vendor: vendorName,
                assessment: assessmentTitle,
              })}
            </SheetDescription>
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
              <Select name="status" defaultValue={currentStatus}>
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
              <Label htmlFor={`finding-note-${findingId}`}>
                {translations("resolutionNote")}
              </Label>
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
          <SheetFooter className="px-4">
            <Button type="submit" form={formId} disabled={isPending}>
              <Save aria-hidden="true" className="size-4" />
              {isPending ? translations("saving") : translations("saveStatus")}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={isPending}
            >
              {commonTranslations("cancel")}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </>
  );
}
