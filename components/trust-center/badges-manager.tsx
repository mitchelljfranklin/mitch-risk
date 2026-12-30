"use client";

import { useEffect, useActionState, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import {
  BadgeCheck,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Pencil,
  Plus,
  Save,
  Trash2,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SectionCard } from "@/components/section-card";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import {
  deleteTrustBadgeAction,
  moveTrustBadgeAction,
  saveTrustBadgeAction,
} from "@/lib/actions/trust-center";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { usePreservedFormSubmit } from "@/hooks/use-preserved-form-submit";
import {
  TRUST_CENTER_DELETE_BUTTON_CLASSES,
  trustCenterFieldError,
} from "@/lib/trust-center-form";

export type TrustBadgeView = {
  id: string;
  title: string;
  issuer: string;
  description: string;
  externalUrl: string;
  imageKey: string;
  issuedDate: string | null;
  expiresDate: string | null;
  published: boolean;
};

type BadgesManagerProps = {
  badges: TrustBadgeView[];
};

export function BadgesManager({ badges }: BadgesManagerProps) {
  const translations = useTranslations("TrustCenterManager.badges");
  const commonTranslations = useTranslations("TrustCenterManager.common");
  const dateFormatter = useFormatter();
  const [editing, setEditing] = useState<"new" | TrustBadgeView | null>(null);
  const publishedCount = badges.filter((badge) => badge.published).length;

  function formatBadgeDate(value: string): string {
    return dateFormatter.dateTime(new Date(`${value}T00:00:00Z`), {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  }

  return (
    <SectionCard
      title={translations("cardTitle")}
      description={
        badges.length > 0
          ? translations("orderSummary", {
              published: publishedCount,
              total: badges.length,
            })
          : undefined
      }
      actions={
        <Button size="sm" onClick={() => setEditing("new")}>
          <Plus aria-hidden="true" className="size-4" />
          {translations("add")}
        </Button>
      }
    >
      <div className="flex flex-col gap-2">
        {badges.length === 0 ? (
          <EmptyState compact icon="badges" title={translations("empty")} />
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {badges.map((badge, index) => {
              const isFirst = index === 0;
              const isLast = index === badges.length - 1;
              const dateParts: string[] = [];
              if (badge.issuedDate) {
                dateParts.push(
                  translations("issuedOn", {
                    date: formatBadgeDate(badge.issuedDate),
                  }),
                );
              }
              if (badge.expiresDate) {
                dateParts.push(
                  translations("expiresOn", {
                    date: formatBadgeDate(badge.expiresDate),
                  }),
                );
              }
              return (
                <div
                  key={badge.id}
                  className="flex items-start justify-between gap-2 rounded-md border p-3"
                >
                  <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex items-center gap-2">
                      <BadgeCheck
                        aria-hidden="true"
                        className="text-muted-foreground size-4"
                      />
                      <span dir="auto" className="truncate text-sm font-medium">
                        {badge.title}
                      </span>
                      {badge.published ? null : (
                        <Badge variant="secondary" className="text-xs">
                          {commonTranslations("draft")}
                        </Badge>
                      )}
                    </div>
                    {badge.issuer ? (
                      <p
                        dir="auto"
                        className="text-muted-foreground truncate text-xs"
                      >
                        {badge.issuer}
                      </p>
                    ) : null}
                    {dateParts.length > 0 ? (
                      <p className="text-muted-foreground text-xs">
                        {dateParts.join(" · ")}
                      </p>
                    ) : null}
                    {badge.externalUrl ? (
                      <a
                        href={badge.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary-text focus-visible:ring-ring inline-flex items-center gap-1 rounded text-xs underline hover:no-underline focus-visible:ring-2 focus-visible:outline-none"
                      >
                        {translations("verificationLink")}
                        <ExternalLink aria-hidden="true" className="size-3" />
                      </a>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <form
                      action={moveTrustBadgeAction}
                      className="flex flex-col"
                    >
                      <input type="hidden" name="id" value={badge.id} />
                      <Button
                        type="submit"
                        name="direction"
                        value="up"
                        variant="ghost"
                        size="icon-xs"
                        disabled={isFirst}
                        aria-label={commonTranslations("moveUp", {
                          name: badge.title,
                        })}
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
                        aria-label={commonTranslations("moveDown", {
                          name: badge.title,
                        })}
                      >
                        <ChevronDown aria-hidden="true" className="size-3.5" />
                      </Button>
                    </form>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setEditing(badge)}
                    >
                      <Pencil aria-hidden="true" className="size-4" />
                      {commonTranslations("edit")}
                    </Button>
                    <form
                      id={`delete-trust-badge-${badge.id}`}
                      action={deleteTrustBadgeAction}
                    >
                      <input type="hidden" name="id" value={badge.id} />
                      <ConfirmDialog
                        title={translations("deleteTitle")}
                        description={translations("deleteDescription", {
                          name: badge.title,
                        })}
                        formId={`delete-trust-badge-${badge.id}`}
                      >
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className={TRUST_CENTER_DELETE_BUTTON_CLASSES}
                          aria-label={commonTranslations("deleteNamed", {
                            name: badge.title,
                          })}
                        >
                          <Trash2 aria-hidden="true" className="size-4" />
                        </Button>
                      </ConfirmDialog>
                    </form>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <Sheet
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      >
        {editing !== null ? (
          <BadgeEditor
            key={editing === "new" ? "new" : editing.id}
            badge={editing === "new" ? null : editing}
            onDone={() => setEditing(null)}
          />
        ) : null}
      </Sheet>
    </SectionCard>
  );
}

function BadgeEditor({
  badge,
  onDone,
}: {
  badge: TrustBadgeView | null;
  onDone: () => void;
}) {
  const translations = useTranslations("TrustCenterManager.badges");
  const commonTranslations = useTranslations("TrustCenterManager.common");
  const [state, formAction, isPending] = useActionState(
    saveTrustBadgeAction,
    undefined,
  );
  const handleSubmit = usePreservedFormSubmit(formAction);
  useActionFeedback(state);

  useEffect(() => {
    if (state?.ok) {
      onDone();
    }
  }, [state, onDone]);

  const isNew = badge === null;
  const formId = "trust-badge-form";

  return (
    <SheetContent className="w-full overflow-y-auto sm:max-w-md">
      <SheetHeader>
        <SheetTitle>
          {isNew ? translations("addTitle") : translations("editTitle")}
        </SheetTitle>
        <SheetDescription>{translations("editorDescription")}</SheetDescription>
      </SheetHeader>
      <form
        id={formId}
        onSubmit={handleSubmit}
        className="flex flex-1 flex-col gap-4 px-4"
      >
        {badge ? <input type="hidden" name="id" value={badge.id} /> : null}
        <FormField
          label={translations("titleLabel")}
          htmlFor="badge-title"
          error={trustCenterFieldError(state, "title")}
        >
          <Input
            id="badge-title"
            name="title"
            defaultValue={badge?.title ?? ""}
            required
          />
        </FormField>
        <FormField
          label={translations("issuer")}
          htmlFor="badge-issuer"
          error={trustCenterFieldError(state, "issuer")}
        >
          <Input
            id="badge-issuer"
            name="issuer"
            defaultValue={badge?.issuer ?? ""}
            placeholder={translations("issuerPlaceholder")}
          />
        </FormField>
        <FormField
          label={translations("description")}
          htmlFor="badge-description"
          error={trustCenterFieldError(state, "description")}
        >
          <Textarea
            id="badge-description"
            name="description"
            rows={2}
            defaultValue={badge?.description ?? ""}
            placeholder={translations("descriptionPlaceholder")}
          />
        </FormField>
        <FormField
          label={translations("verificationUrl")}
          htmlFor="badge-externalUrl"
          error={trustCenterFieldError(state, "externalUrl")}
        >
          <Input
            id="badge-externalUrl"
            name="externalUrl"
            type="url"
            defaultValue={badge?.externalUrl ?? ""}
            placeholder="https://…"
          />
        </FormField>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            label={translations("issuedDate")}
            htmlFor="badge-issuedDate"
            error={trustCenterFieldError(state, "issuedDate")}
          >
            <Input
              id="badge-issuedDate"
              name="issuedDate"
              type="date"
              defaultValue={badge?.issuedDate ?? ""}
            />
          </FormField>
          <FormField
            label={translations("expiresDate")}
            htmlFor="badge-expiresDate"
            error={trustCenterFieldError(state, "expiresDate")}
          >
            <Input
              id="badge-expiresDate"
              name="expiresDate"
              type="date"
              defaultValue={badge?.expiresDate ?? ""}
            />
          </FormField>
        </div>
        <FormField
          label={translations("image")}
          htmlFor="badge-image"
          helpText={
            <>
              {translations("imageHint")}
              {badge?.imageKey ? translations("imageHintKeep") : ""}
            </>
          }
          error={trustCenterFieldError(state, "imageFile")}
        >
          <Input
            id="badge-image"
            name="imageFile"
            type="file"
            accept=".png,.jpg,.jpeg,.gif,.webp"
          />
        </FormField>
        {badge?.imageKey ? (
          <div className="flex items-center gap-2">
            <Checkbox id="badge-removeImage" name="removeImage" />
            <Label htmlFor="badge-removeImage">
              {translations("removeImage")}
            </Label>
          </div>
        ) : null}
        <div className="flex items-center gap-2">
          <Checkbox
            id="badge-published"
            name="published"
            defaultChecked={badge?.published ?? false}
          />
          <Label htmlFor="badge-published">
            {commonTranslations("published")}
          </Label>
        </div>
      </form>
      <SheetFooter className="px-4">
        <Button type="submit" form={formId} disabled={isPending}>
          <Save aria-hidden="true" className="size-4" />
          {isPending ? commonTranslations("saving") : translations("save")}
        </Button>
        <Button type="button" variant="outline" onClick={onDone}>
          {commonTranslations("cancel")}
        </Button>
      </SheetFooter>
    </SheetContent>
  );
}
