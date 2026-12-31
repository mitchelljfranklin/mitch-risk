"use client";

import { useActionState, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Save } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { InfoCallout } from "@/components/info-callout";
import { parseSchedulerTimestamp } from "@/lib/scheduler-status";
import { saveSchedulingSettings } from "./actions";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { usePreservedFormSubmit } from "@/hooks/use-preserved-form-submit";

type BoardPackFormValues = {
  enabled: boolean;
  recipients: string;
  frequency: "weekly" | "monthly";
  dayOfWeek: number;
  dayOfMonth: number;
  lastSentOn: string;
};

type SchedulingFormProps = {
  reminderOffsetDays: number[];
  escalationAfterDays: number;
  defaultDueInDays: number;
  internalSchedulerEnabled: boolean;
  canConfigureBoardPack: boolean;
  boardPack: BoardPackFormValues | null;
};

export function SchedulingForm({
  reminderOffsetDays,
  escalationAfterDays,
  defaultDueInDays,
  internalSchedulerEnabled,
  canConfigureBoardPack,
  boardPack,
}: SchedulingFormProps) {
  const translations = useTranslations("Admin.scheduling");
  const locale = useLocale();
  const [frequency, setFrequency] = useState<"weekly" | "monthly">(
    boardPack?.frequency ?? "monthly",
  );
  const [schedulerEnabled, setSchedulerEnabled] = useState(
    internalSchedulerEnabled,
  );
  const weekdayFormatter = new Intl.DateTimeFormat(locale, {
    weekday: "long",
    timeZone: "UTC",
  });
  const weekdayOptions = Array.from({ length: 7 }, (_, dayIndex) => ({
    value: String(dayIndex),
    label: weekdayFormatter.format(new Date(Date.UTC(2024, 0, 7 + dayIndex))),
  }));
  const dateFormatter = new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  const lastSentDate = boardPack?.lastSentOn
    ? parseSchedulerTimestamp(`${boardPack.lastSentOn}T00:00:00Z`)
    : null;
  const lastSentLabel = lastSentDate
    ? dateFormatter.format(lastSentDate)
    : null;
  const [reminderDays, setReminderDays] = useState<string>(
    reminderOffsetDays.join(", "),
  );
  const [state, action, isPending] = useActionState(
    async (
      previousState: Parameters<typeof saveSchedulingSettings>[0],
      formData: FormData,
    ) => {
      const result = await saveSchedulingSettings(previousState, formData);
      if (result?.ok && result.reminderOffsetDays) {
        setReminderDays(result.reminderOffsetDays.join(", "));
      }
      return result;
    },
    undefined,
  );
  const handleSubmit = usePreservedFormSubmit(action);
  useActionFeedback(state);

  function fieldError(field: string): string | undefined {
    if (!state || state.ok || state.field !== field) return undefined;
    return state.message;
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6">
      <input
        type="hidden"
        name="reminderDays"
        value={reminderDays
          .split(",")
          .map((day) => day.trim())
          .filter(Boolean)
          .join(",")}
      />

      <section className="flex flex-col gap-4">
        <h3 className="text-sm font-semibold">
          {translations("cadenceHeading")}
        </h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            label={translations("reminderLabel")}
            htmlFor="reminderDays"
            helpText={translations("reminderHint")}
            error={fieldError("reminderDays")}
          >
            <Input
              id="reminderDays"
              value={reminderDays}
              onChange={(event) => setReminderDays(event.target.value)}
              placeholder={translations("reminderPlaceholder")}
            />
          </FormField>

          <FormField
            label={translations("escalationLabel")}
            htmlFor="escalationDays"
            helpText={translations("escalationHint")}
            error={fieldError("escalationDays")}
          >
            <Input
              id="escalationDays"
              name="escalationDays"
              type="number"
              min={1}
              defaultValue={escalationAfterDays}
            />
          </FormField>

          <FormField
            label={translations("defaultDueLabel")}
            htmlFor="defaultDueDays"
            helpText={translations("defaultDueHint")}
            error={fieldError("defaultDueDays")}
          >
            <Input
              id="defaultDueDays"
              name="defaultDueDays"
              type="number"
              min={1}
              defaultValue={defaultDueInDays}
            />
          </FormField>

          <div className="grid gap-2">
            <Label htmlFor="internalSchedulerEnabled">
              {translations("schedulerLabel")}
            </Label>
            <div className="border-input bg-background flex h-9 items-center gap-2 rounded-md border px-3 shadow-xs">
              <Checkbox
                key={String(internalSchedulerEnabled)}
                id="internalSchedulerEnabled"
                name="internalSchedulerEnabled"
                defaultChecked={internalSchedulerEnabled}
                aria-describedby="schedulerHint"
                onCheckedChange={(checked) =>
                  setSchedulerEnabled(checked === true)
                }
              />
              <span className="text-sm">
                {schedulerEnabled
                  ? translations("schedulerEnabledState")
                  : translations("schedulerDisabledState")}
              </span>
            </div>
            <p id="schedulerHint" className="text-muted-foreground text-xs">
              {translations("schedulerHint", { endpoint: "/api/cron/run" })}
            </p>
          </div>
        </div>
      </section>

      {canConfigureBoardPack && boardPack ? (
        <>
          <div className="border-border/60 border-t" />
          <section className="flex flex-col gap-4">
            <h3 className="text-sm font-semibold">
              {translations("boardPackHeading")}
            </h3>
            <InfoCallout tone="neutral">
              {translations("boardPackDescription")}
            </InfoCallout>
            <input type="hidden" name="boardPackConfigured" value="1" />
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-3">
                <Checkbox
                  key={`boardPackEnabled-${boardPack.enabled}`}
                  id="boardPackEnabled"
                  name="boardPackEnabled"
                  defaultChecked={boardPack.enabled}
                />
                <Label htmlFor="boardPackEnabled">
                  {translations("boardPack.enabledLabel")}
                </Label>
              </div>
              <p className="text-muted-foreground text-xs">
                {translations("boardPack.enabledHint")}
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                label={translations("boardPack.recipientsLabel")}
                htmlFor="boardPackRecipients"
                helpText={translations("boardPack.recipientsHint")}
                error={fieldError("boardPackRecipients")}
              >
                <Input
                  key={boardPack.recipients}
                  id="boardPackRecipients"
                  name="boardPackRecipients"
                  defaultValue={boardPack.recipients}
                  placeholder="security@example.com, board@example.com"
                />
              </FormField>

              <FormField
                label={translations("boardPack.frequencyLabel")}
                htmlFor="boardPackFrequency"
              >
                {(controlProps) => (
                  <Select
                    name="boardPackFrequency"
                    defaultValue={boardPack.frequency}
                    onValueChange={(value) =>
                      setFrequency(value === "weekly" ? "weekly" : "monthly")
                    }
                  >
                    <SelectTrigger {...controlProps}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="weekly">
                        {translations("boardPack.frequencyWeekly")}
                      </SelectItem>
                      <SelectItem value="monthly">
                        {translations("boardPack.frequencyMonthly")}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                )}
              </FormField>

              {frequency === "weekly" ? (
                <>
                  <input
                    type="hidden"
                    name="boardPackDayOfMonth"
                    value={boardPack.dayOfMonth}
                  />
                  <FormField
                    label={translations("boardPack.dayOfWeekLabel")}
                    htmlFor="boardPackDayOfWeek"
                    error={fieldError("boardPackDayOfWeek")}
                  >
                    {(controlProps) => (
                      <Select
                        key={`boardPackDayOfWeek-${boardPack.dayOfWeek}`}
                        name="boardPackDayOfWeek"
                        defaultValue={String(boardPack.dayOfWeek)}
                      >
                        <SelectTrigger {...controlProps}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {weekdayOptions.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </FormField>
                </>
              ) : (
                <>
                  <input
                    type="hidden"
                    name="boardPackDayOfWeek"
                    value={boardPack.dayOfWeek}
                  />
                  <FormField
                    label={translations("boardPack.dayOfMonthLabel")}
                    htmlFor="boardPackDayOfMonth"
                    error={fieldError("boardPackDayOfMonth")}
                  >
                    <Input
                      key={`boardPackDayOfMonth-${boardPack.dayOfMonth}`}
                      id="boardPackDayOfMonth"
                      name="boardPackDayOfMonth"
                      type="number"
                      min={1}
                      max={31}
                      defaultValue={boardPack.dayOfMonth}
                    />
                  </FormField>
                </>
              )}

              <div className="grid gap-2">
                <p className="text-sm font-medium">
                  {translations("boardPack.statusLabel")}
                </p>
                <div className="border-input bg-muted/30 flex h-9 items-center justify-between gap-2 rounded-md border px-3 text-sm shadow-xs">
                  <span className="text-muted-foreground truncate">
                    {lastSentLabel
                      ? translations("boardPack.lastSent", {
                          date: lastSentLabel,
                        })
                      : translations("boardPack.neverSent")}
                  </span>
                  <Badge
                    variant="secondary"
                    className={
                      lastSentLabel
                        ? "bg-success/10 text-success-text"
                        : undefined
                    }
                  >
                    {lastSentLabel
                      ? translations("boardPack.statusSent")
                      : translations("boardPack.statusPending")}
                  </Badge>
                </div>
              </div>
            </div>
          </section>
        </>
      ) : null}

      <div className="border-border/60 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <p className="text-muted-foreground text-xs">
          {translations("footerHint")}
        </p>
        <Button type="submit" disabled={isPending} size="sm">
          <Save aria-hidden="true" className="size-4" />
          {isPending ? translations("saving") : translations("save")}
        </Button>
      </div>
    </form>
  );
}
