"use client";

import { useActionState, useId, useState } from "react";
import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { FormField } from "@/components/ui/form-field";
import { ProgressBar } from "@/components/progress-bar";
import { SectionCard } from "@/components/section-card";
import {
  CUSTOMER_RESPONSIBILITY_NOTES_MAX_LENGTH,
  CUSTOMER_RESPONSIBILITY_STATUS_STYLES,
  type CustomerResponsibilityStatus,
} from "@/lib/schemas/certification";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  updateResponsibilityAction,
  removeResponsibilityAttachment,
} from "@/lib/actions/customer-responsibility";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { usePreservedFormSubmit } from "@/hooks/use-preserved-form-submit";
import { cn } from "@/lib/utils";
import { ChevronDown, ChevronUp, Paperclip, Save, Trash2 } from "lucide-react";

const STATUS_OPTIONS = [
  "PENDING",
  "IN_PROGRESS",
  "COMPLETED",
  "NOT_APPLICABLE",
] as const;

type ActionView = {
  id: string;
  frameworkName: string;
  controlCode: string;
  controlTitle: string;
  status: string;
  assignedToId: string | null;
  assignedToName: string | null;
  notes: string | null;
  completedAt: Date | null;
};

type AssignableUser = {
  id: string;
  name: string;
};

type CertGroup = {
  key: string;
  certificationName: string;
  certificationId: string | null;
  actions: ActionView[];
};

type AttachmentView = {
  id: string;
  fileName: string;
  displayName: string | null;
};

export function CustomerResponsibilityChecklist({
  groups,
  vendorId,
  canEdit,
  attachments,
  users,
}: {
  groups: CertGroup[];
  vendorId: string;
  canEdit: boolean;
  attachments?: Map<string, AttachmentView[]>;
  users: AssignableUser[];
}) {
  return (
    <div className="flex flex-col gap-4">
      {groups.map((group) => (
        <ChecklistCard
          key={group.key}
          group={group}
          vendorId={vendorId}
          canEdit={canEdit}
          attachments={attachments}
          users={users}
        />
      ))}
    </div>
  );
}

function ChecklistCard({
  group,
  vendorId,
  canEdit,
  attachments,
  users,
}: {
  group: CertGroup;
  vendorId: string;
  canEdit: boolean;
  attachments?: Map<string, AttachmentView[]>;
  users: AssignableUser[];
}) {
  const [expanded, setExpanded] = useState(true);
  const contentId = useId();
  const translations = useTranslations("Vendors.customerResponsibility");
  const total = group.actions.length;
  const completed = group.actions.filter(
    (action) =>
      action.status === "COMPLETED" || action.status === "NOT_APPLICABLE",
  ).length;
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;

  return (
    <SectionCard
      flush
      header={
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold">
                {translations("title")}
                {group.certificationName ? (
                  <span
                    dir="auto"
                    className="text-muted-foreground text-sm font-normal"
                  >
                    {" "}
                    ({group.certificationName})
                  </span>
                ) : null}
              </h2>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-expanded={expanded}
                aria-controls={expanded ? contentId : undefined}
                className="shrink-0"
                onClick={() => setExpanded((prev) => !prev)}
              >
                {expanded ? (
                  <>
                    <ChevronUp aria-hidden="true" className="size-3" />
                    {translations("collapse")}
                  </>
                ) : (
                  <>
                    <ChevronDown aria-hidden="true" className="size-3" />
                    {translations("expand")}
                  </>
                )}
              </Button>
            </div>
            <span className="text-muted-foreground shrink-0 text-xs">
              {translations("progress", { completed, total, percent })}
            </span>
          </div>
          <ProgressBar
            value={percent}
            label={translations("progress", {
              completed,
              total,
              percent,
            })}
            tone={percent >= 100 ? "success" : "accent"}
          />
        </div>
      }
    >
      {expanded ? (
        <div id={contentId} className="px-6 pt-3 pb-6">
          {total === 0 ? (
            <EmptyState compact icon="roles" title={translations("empty")} />
          ) : (
            <div className="flex flex-col divide-y rounded-lg border">
              {group.actions.map((action) => (
                <ActionRow
                  key={action.id}
                  action={action}
                  vendorId={vendorId}
                  canEdit={canEdit}
                  existingAttachments={attachments?.get(action.id) ?? []}
                  users={users}
                />
              ))}
            </div>
          )}
        </div>
      ) : null}
    </SectionCard>
  );
}

function ActionRow({
  action,
  vendorId,
  canEdit,
  existingAttachments,
  users,
}: {
  action: ActionView;
  vendorId: string;
  canEdit: boolean;
  existingAttachments: AttachmentView[];
  users: AssignableUser[];
}) {
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const translations = useTranslations("Vendors.customerResponsibility");
  const detailTranslations = useTranslations("Vendors.detail");
  const attachmentTranslations = useTranslations("Vendors.attachments");
  const commonTranslations = useTranslations("Common");
  const [state, formAction, isPending] = useActionState(
    updateResponsibilityAction,
    undefined,
  );
  const handleSubmit = usePreservedFormSubmit(formAction);
  useActionFeedback(state);

  const metaParts: string[] = [action.frameworkName];
  if (action.assignedToName) {
    metaParts.push(translations("assignedTo", { name: action.assignedToName }));
  }
  if (existingAttachments.length > 0) {
    metaParts.push(
      translations("fileCount", { count: existingAttachments.length }),
    );
  }
  const metaLine = metaParts.length > 0 ? metaParts.join(" · ") : null;

  return (
    <div className="px-3 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col">
          <div className="flex items-center gap-1.5">
            <span dir="ltr" className="text-muted-foreground font-mono text-xs">
              {action.controlCode}
            </span>
            <span dir="auto" className="truncate text-sm">
              {action.controlTitle}
            </span>
          </div>
          {metaLine ? (
            <span dir="auto" className="text-muted-foreground text-xs">
              {metaLine}
            </span>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Badge
            className={cn(
              CUSTOMER_RESPONSIBILITY_STATUS_STYLES[
                action.status as CustomerResponsibilityStatus
              ] ?? "bg-muted text-muted-foreground",
            )}
          >
            {translations.has(`statuses.${action.status}`)
              ? translations(`statuses.${action.status}`)
              : action.status}
          </Badge>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={expanded}
            aria-controls={expanded ? detailsId : undefined}
            className="shrink-0"
            onClick={() => setExpanded((prev) => !prev)}
          >
            {expanded ? (
              <>
                <ChevronUp aria-hidden="true" className="size-3" />
                {translations("collapse")}
              </>
            ) : (
              <>
                <ChevronDown aria-hidden="true" className="size-3" />
                {translations("expand")}
              </>
            )}
          </Button>
        </div>
      </div>

      {expanded ? (
        <div id={detailsId} className="mt-3 flex flex-col gap-3">
          {existingAttachments.length > 0 ? (
            <div className="flex flex-col gap-1">
              <span className="text-muted-foreground text-xs">
                {translations("files")}
              </span>
              {existingAttachments.map((attachment) => (
                <div
                  key={attachment.id}
                  className="flex items-center justify-between gap-2 rounded border px-2 py-1"
                >
                  <a
                    href={`/api/attachments/${attachment.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    dir="auto"
                    className="text-primary-text truncate text-xs underline-offset-4 hover:underline"
                  >
                    {attachment.displayName ?? attachment.fileName}
                  </a>
                  {canEdit ? (
                    <form
                      id={`remove-responsibility-attachment-${attachment.id}`}
                      action={removeResponsibilityAttachment}
                    >
                      <input
                        type="hidden"
                        name="attachmentId"
                        value={attachment.id}
                      />
                      <input type="hidden" name="vendorId" value={vendorId} />
                      <ConfirmDialog
                        title={attachmentTranslations("deleteTitle")}
                        description={attachmentTranslations(
                          "deleteDescription",
                          {
                            name: attachment.displayName ?? attachment.fileName,
                          },
                        )}
                        formId={`remove-responsibility-attachment-${attachment.id}`}
                      >
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="size-8 p-0"
                          aria-label={commonTranslations("delete")}
                        >
                          <Trash2 aria-hidden="true" className="size-3.5" />
                        </Button>
                      </ConfirmDialog>
                    </form>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}

          {canEdit ? (
            <form
              key={`${action.status}:${action.assignedToId ?? ""}:${action.assignedToName ?? ""}:${action.notes ?? ""}:${existingAttachments.map((attachment) => attachment.id).join(",")}`}
              onSubmit={handleSubmit}
              className="flex flex-col gap-3"
            >
              <input type="hidden" name="actionId" value={action.id} />
              <input type="hidden" name="vendorId" value={vendorId} />

              <div className="grid gap-3 sm:grid-cols-2">
                <FormField
                  label={translations("status")}
                  htmlFor={`responsibility-status-${action.id}`}
                >
                  {(controlProps) => (
                    <Select
                      key={action.status}
                      name="status"
                      defaultValue={action.status}
                    >
                      <SelectTrigger id={controlProps.id}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {STATUS_OPTIONS.map((option) => (
                          <SelectItem key={option} value={option}>
                            {translations.has(`statuses.${option}`)
                              ? translations(`statuses.${option}`)
                              : option}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </FormField>
                <FormField
                  label={translations("assignedToLabel")}
                  htmlFor={`responsibility-assigned-${action.id}`}
                >
                  {(controlProps) => (
                    <Select
                      key={action.assignedToId ?? "__unassigned__"}
                      name="assignedToId"
                      defaultValue={action.assignedToId ?? "__unassigned__"}
                    >
                      <SelectTrigger id={controlProps.id}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__unassigned__">
                          {detailTranslations("overview.unassigned")}
                        </SelectItem>
                        {users.map((user) => (
                          <SelectItem key={user.id} value={user.id}>
                            {user.name}
                          </SelectItem>
                        ))}
                        {action.assignedToId &&
                        !users.some(
                          (user) => user.id === action.assignedToId,
                        ) ? (
                          <SelectItem value={action.assignedToId}>
                            {action.assignedToName ?? action.assignedToId}
                          </SelectItem>
                        ) : null}
                      </SelectContent>
                    </Select>
                  )}
                </FormField>
              </div>

              <FormField
                label={
                  <span className="flex items-center gap-1">
                    <Paperclip aria-hidden="true" className="size-3" />
                    {translations("attachment")}
                  </span>
                }
                htmlFor={`responsibility-attachment-${action.id}`}
              >
                <input
                  id={`responsibility-attachment-${action.id}`}
                  name="attachmentFile"
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx"
                  className="text-muted-foreground file:border-input file:bg-background file:text-foreground w-full min-w-0 cursor-pointer text-sm file:me-2 file:cursor-pointer file:rounded-md file:border file:px-3 file:py-1 file:text-sm"
                />
              </FormField>

              <FormField
                label={translations("notes")}
                htmlFor={`responsibility-notes-${action.id}`}
              >
                <Textarea
                  id={`responsibility-notes-${action.id}`}
                  name="notes"
                  defaultValue={action.notes ?? ""}
                  maxLength={CUSTOMER_RESPONSIBILITY_NOTES_MAX_LENGTH}
                  dir="auto"
                  rows={3}
                  placeholder={translations("notesPlaceholder")}
                />
              </FormField>

              <div className="flex items-center gap-2">
                <Button type="submit" disabled={isPending} size="sm">
                  <Save aria-hidden="true" className="size-4" />
                  {isPending ? translations("saving") : translations("save")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setExpanded(false)}
                >
                  {translations("cancel")}
                </Button>
              </div>
            </form>
          ) : (
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div className="flex flex-col gap-0.5">
                <dt className="text-muted-foreground text-xs">
                  {translations("status")}
                </dt>
                <dd>
                  {translations.has(`statuses.${action.status}`)
                    ? translations(`statuses.${action.status}`)
                    : action.status}
                </dd>
              </div>
              <div className="flex flex-col gap-0.5">
                <dt className="text-muted-foreground text-xs">
                  {translations("assignedToLabel")}
                </dt>
                <dd>
                  {action.assignedToName ??
                    detailTranslations("overview.unassigned")}
                </dd>
              </div>
              <div className="flex flex-col gap-0.5 sm:col-span-2">
                <dt className="text-muted-foreground text-xs">
                  {translations("notes")}
                </dt>
                <dd>{action.notes ?? "—"}</dd>
              </div>
            </dl>
          )}
        </div>
      ) : null}
    </div>
  );
}
