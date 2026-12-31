"use client";

import type { ReactNode } from "react";
import { ChevronDown, ChevronUp, Pencil, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { TRUST_CENTER_DELETE_BUTTON_CLASSES } from "@/lib/trust-center-form";

type FormAction = (formData: FormData) => Promise<void> | void;

export function TrustCenterItemList({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col divide-y rounded-lg border">{children}</div>
  );
}

type TrustCenterManagerItemProps = {
  icon?: ReactNode;
  title: string;
  badges?: ReactNode;
  details?: ReactNode;
  isFirst: boolean;
  isLast: boolean;
  itemId: string;
  moveAction: FormAction;
  moveUpLabel: string;
  moveDownLabel: string;
  editLabel: string;
  onEdit: () => void;
  deleteFormId: string;
  deleteAction: FormAction;
  deleteTitle: string;
  deleteDescription: string;
  deleteAriaLabel: string;
};

export function TrustCenterManagerItem({
  icon,
  title,
  badges,
  details,
  isFirst,
  isLast,
  itemId,
  moveAction,
  moveUpLabel,
  moveDownLabel,
  editLabel,
  onEdit,
  deleteFormId,
  deleteAction,
  deleteTitle,
  deleteDescription,
  deleteAriaLabel,
}: TrustCenterManagerItemProps) {
  return (
    <div className="flex items-start justify-between gap-2 p-3">
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {icon}
          <span dir="auto" className="truncate text-sm font-medium">
            {title}
          </span>
          {badges}
        </div>
        {details}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <form action={moveAction} className="flex flex-col">
          <input type="hidden" name="id" value={itemId} />
          <Button
            type="submit"
            name="direction"
            value="up"
            variant="ghost"
            size="icon-xs"
            disabled={isFirst}
            aria-label={moveUpLabel}
          >
            <ChevronUp aria-hidden="true" className="size-3.5" />
          </Button>
          <Button
            type="submit"
            name="direction"
            value="down"
            variant="ghost"
            size="icon-xs"
            disabled={isLast}
            aria-label={moveDownLabel}
          >
            <ChevronDown aria-hidden="true" className="size-3.5" />
          </Button>
        </form>
        <Button type="button" size="sm" variant="outline" onClick={onEdit}>
          <Pencil aria-hidden="true" className="size-4" />
          {editLabel}
        </Button>
        <form id={deleteFormId} action={deleteAction}>
          <input type="hidden" name="id" value={itemId} />
          <ConfirmDialog
            title={deleteTitle}
            description={deleteDescription}
            formId={deleteFormId}
          >
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className={TRUST_CENTER_DELETE_BUTTON_CLASSES}
              aria-label={deleteAriaLabel}
            >
              <Trash2 aria-hidden="true" className="size-4" />
            </Button>
          </ConfirmDialog>
        </form>
      </div>
    </div>
  );
}
