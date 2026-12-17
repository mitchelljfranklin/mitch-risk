"use client";

import { useActionState, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Save } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { saveSchedulingSettings } from "./actions";
import { useActionFeedback } from "@/hooks/use-action-feedback";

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
  cronLastRun: string | null;
  internalSchedulerEnabled: boolean;
  canConfigureBoardPack: boolean;
  boardPack: BoardPackFormValues | null;
};

export function SchedulingForm({
  reminderOffsetDays,
  escalationAfterDays,
  defaultDueInDays,
  cronLastRun,
  internalSchedulerEnabled,
  canConfigureBoardPack,
  boardPack,
}: SchedulingFormProps) {
  const translations = useTranslations("Admin.scheduling");
  const locale = useLocale();
  const [frequency, setFrequency] = useState<"weekly" | "monthly">(
    boardPack?.frequency ?? "monthly",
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
  const lastSentLabel = boardPack?.lastSentOn
    ? dateFormatter.format(new Date(`${boardPack.lastSentOn}T00:00:00Z`))
    : null;
  const [state, action, isPending] = useActionState(
    saveSchedulingSettings,
    undefined,
  );
  useActionFeedback(state);

  const [reminderDays, setReminderDays] = useState<string>(
    reminderOffsetDays.join(", "),
  );

  const cronLabel = (() => {
    if (!cronLastRun) return translations("never");
    const then = new Date(cronLastRun);
    const diffMs = new Date().getTime() - then.getTime();
    if (diffMs < 0) return translations("justNow");
    const minutes = Math.floor(diffMs / 60000);
    if (minutes < 1) return translations("lessThanMinute");
    if (minutes === 1) return translations("minuteAgo");
    if (minutes < 60) return translations("minutesAgo", { count: minutes });
    const hours = Math.floor(minutes / 60);
    if (hours === 1) return translations("hourAgo");
    if (hours < 24) return translations("hoursAgo", { count: hours });
    const days = Math.floor(hours / 24);
    if (days === 1) return translations("dayAgo");
    return translations("daysAgo", { count: days });
  })();

  return (
    <form action={action} className="flex flex-col gap-6">
      <input
        type="hidden"
        name="reminderDays"
        value={reminderDays
          .split(",")
          .map((day) => day.trim())
          .filter(Boolean)
          .join(",")}
      />

      <div className="flex flex-col gap-2">
        <Label htmlFor="reminderDays">{translations("reminderLabel")}</Label>
        <p className="text-muted-foreground text-xs">
          {translations("reminderHint")}
        </p>
        <Input
          id="reminderDays"
          value={reminderDays}
          onChange={(event) => setReminderDays(event.target.value)}
          placeholder={translations("reminderPlaceholder")}
          className="w-48"
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="escalationDays">
          {translations("escalationLabel")}
        </Label>
        <p className="text-muted-foreground text-xs">
          {translations("escalationHint")}
        </p>
        <Input
          id="escalationDays"
          name="escalationDays"
          type="number"
          min={1}
          defaultValue={escalationAfterDays}
          className="w-32"
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="defaultDueDays">
          {translations("defaultDueLabel")}
        </Label>
        <p className="text-muted-foreground text-xs">
          {translations("defaultDueHint")}
        </p>
        <Input
          id="defaultDueDays"
          name="defaultDueDays"
          type="number"
          min={1}
          defaultValue={defaultDueInDays}
          className="w-32"
        />
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-3">
          <Checkbox
            key={String(internalSchedulerEnabled)}
            id="internalSchedulerEnabled"
            name="internalSchedulerEnabled"
            defaultChecked={internalSchedulerEnabled}
          />
          <Label htmlFor="internalSchedulerEnabled">
            {translations("schedulerLabel")}
          </Label>
        </div>
        <p className="text-muted-foreground text-xs">
          {translations("schedulerHint", { endpoint: "/api/cron/run" })}
        </p>
      </div>

      {canConfigureBoardPack && boardPack ? (
        <div className="border-border flex flex-col gap-4 rounded-lg border p-4">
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

          <div className="flex flex-col gap-2">
            <Label htmlFor="boardPackRecipients">
              {translations("boardPack.recipientsLabel")}
            </Label>
            <p className="text-muted-foreground text-xs">
              {translations("boardPack.recipientsHint")}
            </p>
            <Input
              key={boardPack.recipients}
              id="boardPackRecipients"
              name="boardPackRecipients"
              defaultValue={boardPack.recipients}
              placeholder="security@example.com, board@example.com"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="boardPackFrequency">
                {translations("boardPack.frequencyLabel")}
              </Label>
              <Select
                name="boardPackFrequency"
                defaultValue={boardPack.frequency}
                onValueChange={(value) =>
                  setFrequency(value === "weekly" ? "weekly" : "monthly")
                }
              >
                <SelectTrigger id="boardPackFrequency">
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
            </div>
            {frequency === "weekly" ? (
              <>
                <input
                  type="hidden"
                  name="boardPackDayOfMonth"
                  value={boardPack.dayOfMonth}
                />
                <div className="grid gap-2">
                  <Label htmlFor="boardPackDayOfWeek">
                    {translations("boardPack.dayOfWeekLabel")}
                  </Label>
                  <Select
                    key={`boardPackDayOfWeek-${boardPack.dayOfWeek}`}
                    name="boardPackDayOfWeek"
                    defaultValue={String(boardPack.dayOfWeek)}
                  >
                    <SelectTrigger id="boardPackDayOfWeek">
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
                </div>
              </>
            ) : (
              <>
                <input
                  type="hidden"
                  name="boardPackDayOfWeek"
                  value={boardPack.dayOfWeek}
                />
                <div className="grid gap-2">
                  <Label htmlFor="boardPackDayOfMonth">
                    {translations("boardPack.dayOfMonthLabel")}
                  </Label>
                  <Input
                    key={`boardPackDayOfMonth-${boardPack.dayOfMonth}`}
                    id="boardPackDayOfMonth"
                    name="boardPackDayOfMonth"
                    type="number"
                    min={1}
                    max={28}
                    defaultValue={boardPack.dayOfMonth}
                    className="w-32"
                  />
                </div>
              </>
            )}
          </div>

          <p className="text-muted-foreground text-xs">
            {lastSentLabel
              ? translations("boardPack.lastSent", { date: lastSentLabel })
              : translations("boardPack.neverSent")}
          </p>
        </div>
      ) : null}

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={isPending} size="sm">
          <Save aria-hidden="true" className="size-4" />
          {isPending ? translations("saving") : translations("save")}
        </Button>
      </div>

      <p className="text-muted-foreground text-xs">
        {translations("lastRun", { when: cronLabel })}
      </p>
    </form>
  );
}
