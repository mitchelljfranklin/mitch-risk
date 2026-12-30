"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Plus, Save } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { CopyLink } from "@/components/copy-link";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { usePreservedFormSubmit } from "@/hooks/use-preserved-form-submit";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  createApiKeyAction,
  deleteApiKeyAction,
  saveApiSettingsAction,
  toggleApiKeyAction,
} from "./actions";
import { PermissionSelector } from "@/components/permission-selector";

type ApiKeyRow = {
  id: string;
  name: string;
  prefix: string;
  disabled: boolean;
  expiresAt: Date | null;
  lastUsedAt: Date | null;
  requestCount: number;
  allowedIps: string;
  rateLimitPerMin: number | null;
  permissions: string[];
  createdAt: Date;
};

type ApiFormProps = {
  enabled: boolean;
  keys: ApiKeyRow[];
  allowedPermissions: string[];
};

export function ApiForm({ enabled, keys, allowedPermissions }: ApiFormProps) {
  const translations = useTranslations("Admin.api");
  const dateFormatter = useFormatter();
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const [createState, createAction, createPending] = useActionState(
    createApiKeyAction,
    undefined,
  );
  useActionFeedback(createState);
  const [saveState, saveAction, savePending] = useActionState(
    saveApiSettingsAction,
    undefined,
  );
  useActionFeedback(saveState);
  const handleCreateSubmit = usePreservedFormSubmit(createAction);
  const handleSaveSubmit = usePreservedFormSubmit(saveAction);
  const createFormRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (createState?.ok) {
      createFormRef.current?.reset();
    }
  }, [createState]);

  const showNewKey =
    createState?.ok && createState.key && createState.key !== dismissedKey
      ? createState.key
      : null;

  function createFieldError(field: string): string | undefined {
    if (!createState || createState.ok || createState.field !== field) {
      return undefined;
    }
    return createState.message;
  }

  const showCreateAlert =
    createState &&
    !createState.ok &&
    createState.field !== "name" &&
    createState.field !== "permissions" &&
    createState.field !== "allowedIps" &&
    createState.field !== "rateLimit";

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={handleSaveSubmit} className="grid gap-4">
        <div className="flex items-center gap-3">
          <Checkbox
            key={String(enabled)}
            id="apiEnabled"
            name="enabled"
            defaultChecked={enabled}
          />
          <Label htmlFor="apiEnabled">{translations("enabled")}</Label>
        </div>
        <p className="text-muted-foreground text-xs">
          {translations("enabledHint")}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={savePending} size="sm">
            <Save aria-hidden="true" className="size-4" />
            {savePending ? translations("saving") : translations("save")}
          </Button>
          <Button asChild variant="outline" size="sm">
            <a href="/docs" target="_blank" rel="noopener noreferrer">
              {translations("docs")}
            </a>
          </Button>
        </div>
      </form>

      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium">
            {translations("keysTitle", { count: keys.length })}
          </h3>
        </div>

        {showNewKey ? (
          <div className="border-success/30 bg-success/10 rounded-md border p-4">
            <p className="text-success-text text-sm font-semibold">
              {translations("keyCreatedTitle")}
            </p>
            <p className="text-muted-foreground mt-1 text-xs">
              {translations("keyCreatedHint")}
            </p>
            <div className="mt-2">
              <CopyLink value={showNewKey} />
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="mt-3"
              onClick={() => setDismissedKey(showNewKey)}
            >
              {translations("done")}
            </Button>
          </div>
        ) : null}

        <form
          ref={createFormRef}
          onSubmit={handleCreateSubmit}
          className="flex flex-col gap-3 rounded-md border p-4"
        >
          <h4 className="text-sm font-medium">{translations("createTitle")}</h4>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <FormField
              label={translations("name")}
              htmlFor="keyName"
              error={createFieldError("name")}
            >
              <Input
                id="keyName"
                name="name"
                placeholder={translations("namePlaceholder")}
                maxLength={100}
                required
              />
            </FormField>
            <FormField label={translations("expiry")} htmlFor="expiresIn">
              {(controlProps) => (
                <Select name="expiresIn" defaultValue="90">
                  <SelectTrigger {...controlProps}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="30">
                      {translations("expiryOptions.30")}
                    </SelectItem>
                    <SelectItem value="90">
                      {translations("expiryOptions.90")}
                    </SelectItem>
                    <SelectItem value="180">
                      {translations("expiryOptions.180")}
                    </SelectItem>
                    <SelectItem value="365">
                      {translations("expiryOptions.365")}
                    </SelectItem>
                    <SelectItem value="permanent">
                      {translations("expiryOptions.permanent")}
                    </SelectItem>
                  </SelectContent>
                </Select>
              )}
            </FormField>
            <FormField
              label={translations("allowedIps")}
              htmlFor="allowedIps"
              error={createFieldError("allowedIps")}
            >
              <Input
                id="allowedIps"
                name="allowedIps"
                placeholder={translations("allowedIpsPlaceholder")}
              />
            </FormField>
            <FormField
              label={translations("rateLimit")}
              htmlFor="rateLimit"
              error={createFieldError("rateLimit")}
            >
              <Input
                id="rateLimit"
                name="rateLimit"
                type="number"
                min={1}
                placeholder={translations("rateLimitPlaceholder")}
              />
            </FormField>
          </div>
          <PermissionSelector allowedPermissions={allowedPermissions} />
          {createFieldError("permissions") ? (
            <p className="text-destructive text-xs" role="alert">
              {createFieldError("permissions")}
            </p>
          ) : null}
          {showCreateAlert ? (
            <p className="text-destructive text-xs" role="alert">
              {createState?.message}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" size="sm" disabled={createPending}>
              <Plus aria-hidden="true" className="size-4" />
              {createPending
                ? translations("creating")
                : translations("create")}
            </Button>
          </div>
        </form>

        {keys.length === 0 ? (
          <EmptyState compact icon="keys" title={translations("empty")} />
        ) : (
          <div className="flex flex-col divide-y rounded-lg border">
            {keys.map((key) => (
              <div
                key={key.id}
                className="flex flex-wrap items-center justify-between gap-3 p-3"
              >
                <div className="flex min-w-0 flex-col">
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="font-mono text-xs">{key.prefix}</code>
                    <span className="text-sm font-medium">{key.name}</span>
                    {key.permissions && key.permissions.length > 0 ? (
                      <Badge
                        variant="secondary"
                        className="text-xs"
                        title={key.permissions.join(", ")}
                      >
                        {translations("permissionCount", {
                          count: key.permissions.length,
                        })}
                      </Badge>
                    ) : (
                      <Badge
                        variant="secondary"
                        className="bg-warning/10 text-warning-text text-xs"
                      >
                        {translations("noPermissions")}
                      </Badge>
                    )}
                    {key.disabled ? (
                      <Badge variant="destructive" className="text-xs">
                        {translations("revoked")}
                      </Badge>
                    ) : key.expiresAt && key.expiresAt < new Date() ? (
                      <Badge variant="destructive" className="text-xs">
                        {translations("expired")}
                      </Badge>
                    ) : null}
                  </div>
                  <span className="text-muted-foreground text-xs">
                    {key.lastUsedAt
                      ? translations("lastUsed", {
                          date: dateFormatter.dateTime(
                            new Date(key.lastUsedAt),
                            {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            },
                          ),
                        })
                      : translations("neverUsed")}
                    {key.requestCount > 0
                      ? ` · ${translations("requestCount", {
                          count: key.requestCount,
                        })}`
                      : ""}
                    {key.allowedIps
                      ? ` · ${translations("ips", {
                          ips: key.allowedIps.replace(/\n/g, ", "),
                        })}`
                      : ""}
                    {key.rateLimitPerMin
                      ? ` · ${translations("rateLimitSuffix", {
                          value: key.rateLimitPerMin,
                        })}`
                      : ""}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <form id={`toggle-key-${key.id}`} action={toggleApiKeyAction}>
                    <input type="hidden" name="keyId" value={key.id} />
                    <input
                      type="hidden"
                      name="disabled"
                      value={key.disabled ? "false" : "true"}
                    />
                    {key.disabled ? (
                      <Button type="submit" size="sm" variant="ghost">
                        {translations("enable")}
                      </Button>
                    ) : (
                      <ConfirmDialog
                        title={translations("revokeTitle")}
                        description={translations("revokeDescription", {
                          name: key.name,
                        })}
                        confirmLabel={translations("revoke")}
                        formId={`toggle-key-${key.id}`}
                      >
                        <Button type="button" size="sm" variant="ghost">
                          {translations("revoke")}
                        </Button>
                      </ConfirmDialog>
                    )}
                  </form>
                  <form id={`delete-key-${key.id}`} action={deleteApiKeyAction}>
                    <input type="hidden" name="keyId" value={key.id} />
                    <ConfirmDialog
                      title={translations("deleteTitle")}
                      description={translations("deleteDescription", {
                        name: key.name,
                      })}
                      formId={`delete-key-${key.id}`}
                    >
                      <Button type="button" size="sm" variant="ghost">
                        {translations("delete")}
                      </Button>
                    </ConfirmDialog>
                  </form>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
