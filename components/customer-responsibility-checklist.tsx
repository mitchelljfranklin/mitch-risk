"use client";

import { useActionState, useId, useState } from "react";
import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ProgressBar } from "@/components/progress-bar";
import { SectionCard } from "@/components/section-card";
import {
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
  controlCode: string;
  controlTitle: string;
  status: string;
  assignedToName: string | null;
  notes: string | null;
  completedAt: Date | null;
};

type CertGroup = {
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
}: {
  groups: CertGroup[];
  vendorId: string;
  canEdit: boolean;
  attachments?: Map<string, AttachmentView[]>;
}) {
  return (
    <div className="flex flex-col gap-4">
      {groups.map((group) => (
        <ChecklistCard
          key={group.certificationId ?? "unlinked"}
          group={group}
          vendorId={vendorId}
          canEdit={canEdit}
          attachments={attachments}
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
}: {
  group: CertGroup;
  vendorId: string;
  canEdit: boolean;
  attachments?: Map<string, AttachmentView[]>;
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
                  <span className="text-muted-foreground text-sm font-normal">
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
                className="h-6 shrink-0 px-1.5 text-xs"
                onClick={() => setExpanded((prev) => !prev)}
              >
                {expanded ? (
                  <>
                    <ChevronUp className="size-3" />
                    {translations("collapse")}
                  </>
                ) : (
                  <>
                    <ChevronDown className="size-3" />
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
            className={
              percent >= 100
                ? "bg-[var(--rag-green)]"
                : percent >= 50
                  ? "bg-[var(--rag-amber)]"
                  : "bg-[var(--rag-red)]"
            }
          />
        </div>
      }
    >
      {expanded ? (
        <div id={contentId} className="px-6 pt-3 pb-6">
          {total === 0 ? (
            <p className="text-muted-foreground text-sm">
              {translations("empty")}
            </p>
          ) : (
            <div className="flex flex-col divide-y rounded-lg border">
              {group.actions.map((action) => (
                <ActionRow
                  key={action.id}
                  action={action}
                  vendorId={vendorId}
                  canEdit={canEdit}
                  existingAttachments={attachments?.get(action.id) ?? []}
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
}: {
  action: ActionView;
  vendorId: string;
  canEdit: boolean;
  existingAttachments: AttachmentView[];
}) {
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const translations = useTranslations("Vendors.customerResponsibility");
  const attachmentTranslations = useTranslations("Vendors.attachments");
  const commonTranslations = useTranslations("Common");
  const [state, formAction, isPending] = useActionState(
    updateResponsibilityAction,
    undefined,
  );
  useActionFeedback(state);

  const metaParts: string[] = [];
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
            <span className="text-muted-foreground font-mono text-xs">
              {action.controlCode}
            </span>
            <span className="truncate text-sm">{action.controlTitle}</span>
          </div>
          {metaLine ? (
            <span className="text-muted-foreground text-xs">{metaLine}</span>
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
          {canEdit ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-expanded={expanded}
              aria-controls={expanded ? detailsId : undefined}
              className="h-6 shrink-0 px-1.5 text-xs"
              onClick={() => setExpanded((prev) => !prev)}
            >
              {expanded ? (
                <>
                  <ChevronUp className="size-3" />
                  {translations("collapse")}
                </>
              ) : (
                <>
                  <ChevronDown className="size-3" />
                  {translations("expand")}
                </>
              )}
            </Button>
          ) : null}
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
                    className="text-primary-text truncate text-xs hover:underline"
                  >
                    {attachment.displayName ?? attachment.fileName}
                  </a>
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
                      description={attachmentTranslations("deleteDescription", {
                        name: attachment.displayName ?? attachment.fileName,
                      })}
                      formId={`remove-responsibility-attachment-${attachment.id}`}
                    >
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-6 w-6 p-0"
                        aria-label={commonTranslations("delete")}
                      >
                        <Trash2 className="size-3" />
                      </Button>
                    </ConfirmDialog>
                  </form>
                </div>
              ))}
            </div>
          ) : null}

          <form action={formAction} className="flex flex-col gap-3">
            <input type="hidden" name="actionId" value={action.id} />
            <input type="hidden" name="vendorId" value={vendorId} />

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <Label
                  htmlFor={`responsibility-status-${action.id}`}
                  className="text-xs"
                >
                  {translations("status")}
                </Label>
                <Select
                  key={action.status}
                  name="status"
                  defaultValue={action.status}
                >
                  <SelectTrigger
                    id={`responsibility-status-${action.id}`}
                    className="h-7 text-xs"
                  >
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
              </div>
              <div className="flex flex-col gap-1">
                <Label
                  htmlFor={`responsibility-assigned-${action.id}`}
                  className="text-xs"
                >
                  {translations("assignedToLabel")}
                </Label>
                <Input
                  id={`responsibility-assigned-${action.id}`}
                  name="assignedToId"
                  placeholder={translations("assignedToPlaceholder")}
                  defaultValue={action.assignedToName ?? ""}
                  className="h-7 text-xs"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <Label
                htmlFor={`responsibility-attachment-${action.id}`}
                className="flex items-center gap-1 text-xs"
              >
                <Paperclip className="size-3" />
                {translations("attachment")}
              </Label>
              <input
                id={`responsibility-attachment-${action.id}`}
                name="attachmentFile"
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx"
                className="text-muted-foreground file:border-input file:bg-background file:text-foreground w-full min-w-0 cursor-pointer text-xs file:me-2 file:cursor-pointer file:rounded-md file:border file:px-2 file:py-0.5 file:text-xs"
              />
            </div>

            <div className="flex flex-col gap-1">
              <Label
                htmlFor={`responsibility-notes-${action.id}`}
                className="text-xs"
              >
                {translations("notes")}
              </Label>
              <Textarea
                id={`responsibility-notes-${action.id}`}
                name="notes"
                defaultValue={action.notes ?? ""}
                rows={2}
                className="text-xs"
                placeholder={translations("notesPlaceholder")}
              />
            </div>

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
        </div>
      ) : null}
    </div>
  );
}
