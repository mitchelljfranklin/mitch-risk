"use client";

import { useEffect, useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import {
  ChevronDown,
  ChevronUp,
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
  deleteTrustSubprocessorAction,
  moveTrustSubprocessorAction,
  saveTrustSubprocessorAction,
} from "@/lib/actions/trust-center";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { usePreservedFormSubmit } from "@/hooks/use-preserved-form-submit";
import {
  TRUST_CENTER_DELETE_BUTTON_CLASSES,
  trustCenterFieldError,
} from "@/lib/trust-center-form";

export type TrustSubprocessorView = {
  id: string;
  name: string;
  purpose: string;
  location: string;
  websiteUrl: string;
  logoKey: string;
  published: boolean;
};

type SubprocessorsManagerProps = {
  subprocessors: TrustSubprocessorView[];
};

export function SubprocessorsManager({
  subprocessors,
}: SubprocessorsManagerProps) {
  const translations = useTranslations("TrustCenterManager.subprocessors");
  const commonTranslations = useTranslations("TrustCenterManager.common");
  const [editing, setEditing] = useState<"new" | TrustSubprocessorView | null>(
    null,
  );

  return (
    <SectionCard
      title={translations("cardTitle")}
      actions={
        <Button size="sm" onClick={() => setEditing("new")}>
          <Plus aria-hidden="true" className="size-4" />
          {translations("add")}
        </Button>
      }
    >
      <div className="flex flex-col gap-2">
        {subprocessors.length === 0 ? (
          <EmptyState
            compact
            icon="subprocessors"
            title={translations("empty")}
          />
        ) : (
          <div className="flex flex-col divide-y rounded-lg border">
            {subprocessors.map((subprocessor, index) => {
              const isFirst = index === 0;
              const isLast = index === subprocessors.length - 1;
              return (
                <div
                  key={subprocessor.id}
                  className="flex items-start justify-between gap-2 p-3"
                >
                  <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex items-center gap-2">
                      {subprocessor.logoKey ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={`/api/trust/subprocessors/${subprocessor.id}/image?v=${subprocessor.logoKey}`}
                          alt=""
                          loading="lazy"
                          className="size-6 shrink-0 object-contain"
                        />
                      ) : null}
                      <span dir="auto" className="truncate text-sm font-medium">
                        {subprocessor.name}
                      </span>
                      {subprocessor.published ? null : (
                        <Badge variant="secondary" className="text-xs">
                          {commonTranslations("draft")}
                        </Badge>
                      )}
                    </div>
                    {subprocessor.purpose ? (
                      <p
                        dir="auto"
                        className="text-muted-foreground truncate text-xs"
                      >
                        {subprocessor.purpose}
                      </p>
                    ) : null}
                    {subprocessor.location ? (
                      <p dir="auto" className="text-muted-foreground text-xs">
                        {subprocessor.location}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <form
                      action={moveTrustSubprocessorAction}
                      className="flex flex-col"
                    >
                      <input type="hidden" name="id" value={subprocessor.id} />
                      <Button
                        type="submit"
                        name="direction"
                        value="up"
                        variant="ghost"
                        size="icon-xs"
                        disabled={isFirst}
                        aria-label={commonTranslations("moveUp", {
                          name: subprocessor.name,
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
                          name: subprocessor.name,
                        })}
                      >
                        <ChevronDown aria-hidden="true" className="size-3.5" />
                      </Button>
                    </form>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setEditing(subprocessor)}
                    >
                      <Pencil aria-hidden="true" className="size-4" />
                      {commonTranslations("edit")}
                    </Button>
                    <form
                      id={`delete-trust-subprocessor-${subprocessor.id}`}
                      action={deleteTrustSubprocessorAction}
                    >
                      <input type="hidden" name="id" value={subprocessor.id} />
                      <ConfirmDialog
                        title={translations("deleteTitle")}
                        description={translations("deleteDescription", {
                          name: subprocessor.name,
                        })}
                        formId={`delete-trust-subprocessor-${subprocessor.id}`}
                      >
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className={TRUST_CENTER_DELETE_BUTTON_CLASSES}
                          aria-label={commonTranslations("deleteNamed", {
                            name: subprocessor.name,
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
          <SubprocessorEditor
            key={editing === "new" ? "new" : editing.id}
            subprocessor={editing === "new" ? null : editing}
            onDone={() => setEditing(null)}
          />
        ) : null}
      </Sheet>
    </SectionCard>
  );
}

function SubprocessorEditor({
  subprocessor,
  onDone,
}: {
  subprocessor: TrustSubprocessorView | null;
  onDone: () => void;
}) {
  const translations = useTranslations("TrustCenterManager.subprocessors");
  const commonTranslations = useTranslations("TrustCenterManager.common");
  const [state, formAction, isPending] = useActionState(
    saveTrustSubprocessorAction,
    undefined,
  );
  const handleSubmit = usePreservedFormSubmit(formAction);
  useActionFeedback(state);

  useEffect(() => {
    if (state?.ok) {
      onDone();
    }
  }, [state, onDone]);

  const isNew = subprocessor === null;
  const formId = "trust-subprocessor-form";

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
        {subprocessor ? (
          <input type="hidden" name="id" value={subprocessor.id} />
        ) : null}
        <FormField
          label={translations("name")}
          htmlFor="subprocessor-name"
          error={trustCenterFieldError(state, "name")}
        >
          <Input
            id="subprocessor-name"
            name="name"
            defaultValue={subprocessor?.name ?? ""}
            required
          />
        </FormField>
        <FormField
          label={translations("purpose")}
          htmlFor="subprocessor-purpose"
          error={trustCenterFieldError(state, "purpose")}
        >
          <Textarea
            id="subprocessor-purpose"
            name="purpose"
            rows={2}
            defaultValue={subprocessor?.purpose ?? ""}
            placeholder={translations("purposePlaceholder")}
          />
        </FormField>
        <FormField
          label={translations("location")}
          htmlFor="subprocessor-location"
          error={trustCenterFieldError(state, "location")}
        >
          <Input
            id="subprocessor-location"
            name="location"
            defaultValue={subprocessor?.location ?? ""}
            placeholder={translations("locationPlaceholder")}
          />
        </FormField>
        <FormField
          label={translations("website")}
          htmlFor="subprocessor-websiteUrl"
          error={trustCenterFieldError(state, "websiteUrl")}
        >
          <Input
            id="subprocessor-websiteUrl"
            name="websiteUrl"
            type="url"
            defaultValue={subprocessor?.websiteUrl ?? ""}
            placeholder="https://…"
          />
        </FormField>
        <FormField
          label={translations("logo")}
          htmlFor="subprocessor-logoFile"
          helpText={
            <>
              {translations("logoHint")}
              {subprocessor?.logoKey ? translations("logoHintKeep") : ""}
            </>
          }
          error={trustCenterFieldError(state, "logoFile")}
        >
          <Input
            id="subprocessor-logoFile"
            name="logoFile"
            type="file"
            accept=".png,.jpg,.jpeg,.gif,.webp"
          />
        </FormField>
        <FormField
          label={translations("logoUrl")}
          htmlFor="subprocessor-logoUrl"
          helpText={translations("logoUrlHint")}
          error={trustCenterFieldError(state, "logoUrl")}
        >
          <Input
            id="subprocessor-logoUrl"
            name="logoUrl"
            type="url"
            placeholder={translations("logoUrlPlaceholder")}
          />
        </FormField>
        {subprocessor?.logoKey ? (
          <div className="flex items-center gap-2">
            <Checkbox id="subprocessor-removeLogo" name="removeLogo" />
            <Label htmlFor="subprocessor-removeLogo">
              {translations("removeLogo")}
            </Label>
          </div>
        ) : null}
        <div className="flex items-center gap-2">
          <Checkbox
            id="subprocessor-published"
            name="published"
            defaultChecked={subprocessor?.published ?? false}
          />
          <Label htmlFor="subprocessor-published">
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
