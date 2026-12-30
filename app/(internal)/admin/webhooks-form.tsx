"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { CopyLink } from "@/components/copy-link";
import { EmptyState } from "@/components/empty-state";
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
import { SubmitButton } from "@/components/ui/submit-button";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { usePreservedFormSubmit } from "@/hooks/use-preserved-form-submit";
import type { WebhookPlatform } from "../../../prisma/generated/prisma/client";
import {
  createWebhookAction,
  deleteWebhookAction,
  toggleWebhookAction,
} from "./actions";

const EVENT_VALUES = [
  "ASSESSMENT_SUBMITTED",
  "ASSESSMENT_OVERDUE",
  "FINDING_CREATED",
  "FINDING_RESOLVED",
  "CERTIFICATION_EXPIRING",
] as const;

const PLATFORM_OPTIONS: { value: WebhookPlatform }[] = [
  { value: "GENERIC" },
  { value: "SLACK" },
  { value: "MICROSOFT_TEAMS" },
  { value: "DISCORD" },
];

type WebhookRow = {
  id: string;
  name: string;
  url: string;
  enabled: boolean;
  events: string[];
  platform: WebhookPlatform;
  createdAt: Date;
};

type WebhooksFormProps = {
  endpoints: WebhookRow[];
};

export function WebhooksForm({ endpoints }: WebhooksFormProps) {
  const translations = useTranslations("Admin.webhooks");
  const [showNew, setShowNew] = useState(false);
  const [dismissedSecret, setDismissedSecret] = useState<string | null>(null);
  const [createState, createAction, isCreating] = useActionState(
    createWebhookAction,
    undefined,
  );
  useActionFeedback(createState, () => {
    setShowNew(false);
  });
  const handleCreateSubmit = usePreservedFormSubmit(createAction);

  function fieldError(field: string): string | undefined {
    if (!createState || createState.ok || createState.field !== field) {
      return undefined;
    }
    return createState.message;
  }

  const createdSecret =
    createState?.ok &&
    createState.secret &&
    createState.secret !== dismissedSecret
      ? createState.secret
      : null;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium">
          {translations("endpointsTitle", { count: endpoints.length })}
        </h3>
        {!showNew ? (
          <Button size="sm" onClick={() => setShowNew(true)}>
            <Plus aria-hidden="true" className="size-4" />
            {translations("add")}
          </Button>
        ) : null}
      </div>

      {createdSecret ? (
        <div className="border-success/30 bg-success/10 rounded-md border p-4">
          <p className="text-success-text text-sm font-semibold">
            {translations("secretCreatedTitle")}
          </p>
          <p className="text-muted-foreground mt-1 text-xs">
            {translations("secretCreatedHint")}
          </p>
          <div className="mt-2">
            <CopyLink value={createdSecret} />
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="mt-3"
            onClick={() => setDismissedSecret(createdSecret)}
          >
            {translations("done")}
          </Button>
        </div>
      ) : null}

      {showNew ? (
        <form
          onSubmit={handleCreateSubmit}
          className="flex flex-col gap-3 rounded-md border p-4"
        >
          <h4 className="text-sm font-medium">{translations("newTitle")}</h4>
          <div className="grid gap-3">
            <FormField
              label={translations("name")}
              htmlFor="webhookName"
              error={fieldError("name")}
            >
              <Input
                id="webhookName"
                name="name"
                placeholder={translations("namePlaceholder")}
              />
            </FormField>
            <FormField
              label={translations("url")}
              htmlFor="webhookUrl"
              error={fieldError("url")}
            >
              <Input
                id="webhookUrl"
                name="url"
                placeholder={translations("urlPlaceholder")}
                required
              />
            </FormField>
            <FormField
              label={translations("platform")}
              htmlFor="webhookPlatform"
              error={fieldError("platform")}
            >
              {(controlProps) => (
                <Select name="platform" defaultValue="GENERIC">
                  <SelectTrigger {...controlProps}>
                    <SelectValue
                      placeholder={translations("platformPlaceholder")}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {PLATFORM_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {translations(`platforms.${option.value}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </FormField>
            <FormField
              label={
                <>
                  {translations("secret")}{" "}
                  <span className="text-muted-foreground font-normal">
                    {translations("optional")}
                  </span>
                </>
              }
              htmlFor="webhookSecret"
              helpText={translations("secretHint")}
              error={fieldError("secret")}
            >
              <Input
                id="webhookSecret"
                name="secret"
                autoComplete="new-password"
                placeholder={translations("secretPlaceholder")}
              />
            </FormField>
            <fieldset className="flex flex-col gap-2">
              <legend className="text-xs font-medium">
                {translations("events")}
              </legend>
              <div className="flex flex-wrap gap-3">
                {EVENT_VALUES.map((event) => (
                  <div key={event} className="flex items-center gap-2">
                    <Checkbox
                      id={`event-${event}`}
                      name="events"
                      value={event}
                      defaultChecked
                    />
                    <Label
                      htmlFor={`event-${event}`}
                      className="text-xs font-normal"
                    >
                      {translations(`eventLabels.${event}`)}
                    </Label>
                  </div>
                ))}
              </div>
              {fieldError("events") ? (
                <p className="text-destructive text-xs" role="alert">
                  {fieldError("events")}
                </p>
              ) : null}
            </fieldset>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SubmitButton
              type="submit"
              size="sm"
              disabled={isCreating}
              icon={<Plus aria-hidden="true" className="size-4" />}
            >
              {isCreating ? translations("creating") : translations("create")}
            </SubmitButton>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowNew(false)}
            >
              {translations("cancel")}
            </Button>
          </div>
        </form>
      ) : null}

      {endpoints.length === 0 ? (
        showNew ? null : (
          <EmptyState compact icon="webhooks" title={translations("empty")} />
        )
      ) : (
        <div className="flex flex-col divide-y rounded-lg border">
          {endpoints.map((endpoint) => (
            <div key={endpoint.id} className="flex flex-col gap-2 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  {endpoint.name ? (
                    <span className="text-sm font-medium">{endpoint.name}</span>
                  ) : null}
                  <span className="text-muted-foreground block truncate text-xs">
                    {endpoint.url}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge
                    variant="secondary"
                    className={
                      endpoint.enabled
                        ? "bg-success/10 text-success-text text-xs"
                        : "text-xs"
                    }
                  >
                    {endpoint.enabled
                      ? translations("active")
                      : translations("disabled")}
                  </Badge>
                  <form action={toggleWebhookAction}>
                    <input type="hidden" name="webhookId" value={endpoint.id} />
                    <input
                      type="hidden"
                      name="enabled"
                      value={endpoint.enabled ? "false" : "true"}
                    />
                    <Button type="submit" variant="ghost" size="sm">
                      {endpoint.enabled
                        ? translations("disable")
                        : translations("enable")}
                    </Button>
                  </form>
                  <form
                    id={`delete-webhook-${endpoint.id}`}
                    action={deleteWebhookAction}
                  >
                    <input type="hidden" name="webhookId" value={endpoint.id} />
                    <ConfirmDialog
                      title={translations("deleteTitle")}
                      description={translations("deleteDescription", {
                        url: endpoint.url,
                      })}
                      confirmLabel={translations("delete")}
                      formId={`delete-webhook-${endpoint.id}`}
                    >
                      <Button type="button" variant="ghost" size="sm">
                        {translations("delete")}
                      </Button>
                    </ConfirmDialog>
                  </form>
                </div>
              </div>
              <div className="flex flex-wrap gap-1">
                <Badge variant="outline" className="text-xs">
                  {translations(`platforms.${endpoint.platform}`)}
                </Badge>
                {endpoint.events.map((event) => (
                  <Badge key={event} variant="outline" className="text-xs">
                    {translations(`eventLabels.${event}`)}
                  </Badge>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
