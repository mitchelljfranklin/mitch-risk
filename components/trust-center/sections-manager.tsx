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
  deleteTrustSectionAction,
  moveTrustSectionAction,
  saveTrustSectionAction,
} from "@/lib/actions/trust-center";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { usePreservedFormSubmit } from "@/hooks/use-preserved-form-submit";
import {
  TRUST_CENTER_DELETE_BUTTON_CLASSES,
  trustCenterFieldError,
} from "@/lib/trust-center-form";

export type TrustSectionView = {
  id: string;
  title: string;
  body: string;
  published: boolean;
};

type SectionsManagerProps = {
  sections: TrustSectionView[];
};

export function SectionsManager({ sections }: SectionsManagerProps) {
  const translations = useTranslations("TrustCenterManager.sections");
  const commonTranslations = useTranslations("TrustCenterManager.common");
  const [editing, setEditing] = useState<"new" | TrustSectionView | null>(null);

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
        {sections.length === 0 ? (
          <EmptyState compact icon="sections" title={translations("empty")} />
        ) : (
          <div className="flex flex-col divide-y rounded-lg border">
            {sections.map((section, index) => {
              const isFirst = index === 0;
              const isLast = index === sections.length - 1;
              return (
                <div
                  key={section.id}
                  className="flex items-start justify-between gap-2 p-3"
                >
                  <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex items-center gap-2">
                      <span dir="auto" className="truncate text-sm font-medium">
                        {section.title}
                      </span>
                      {section.published ? null : (
                        <Badge variant="secondary" className="text-xs">
                          {commonTranslations("draft")}
                        </Badge>
                      )}
                    </div>
                    {section.body ? (
                      <p
                        dir="auto"
                        className="text-muted-foreground truncate text-xs"
                      >
                        {section.body.slice(0, 120)}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <form
                      action={moveTrustSectionAction}
                      className="flex flex-col"
                    >
                      <input type="hidden" name="id" value={section.id} />
                      <Button
                        type="submit"
                        name="direction"
                        value="up"
                        variant="ghost"
                        size="icon-xs"
                        disabled={isFirst}
                        aria-label={commonTranslations("moveUp", {
                          name: section.title,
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
                          name: section.title,
                        })}
                      >
                        <ChevronDown aria-hidden="true" className="size-3.5" />
                      </Button>
                    </form>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setEditing(section)}
                    >
                      <Pencil aria-hidden="true" className="size-4" />
                      {commonTranslations("edit")}
                    </Button>
                    <form
                      id={`delete-trust-section-${section.id}`}
                      action={deleteTrustSectionAction}
                    >
                      <input type="hidden" name="id" value={section.id} />
                      <ConfirmDialog
                        title={translations("deleteTitle")}
                        description={translations("deleteDescription", {
                          name: section.title,
                        })}
                        formId={`delete-trust-section-${section.id}`}
                      >
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className={TRUST_CENTER_DELETE_BUTTON_CLASSES}
                          aria-label={commonTranslations("deleteNamed", {
                            name: section.title,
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
          <SectionEditor
            key={editing === "new" ? "new" : editing.id}
            section={editing === "new" ? null : editing}
            onDone={() => setEditing(null)}
          />
        ) : null}
      </Sheet>
    </SectionCard>
  );
}

function SectionEditor({
  section,
  onDone,
}: {
  section: TrustSectionView | null;
  onDone: () => void;
}) {
  const translations = useTranslations("TrustCenterManager.sections");
  const commonTranslations = useTranslations("TrustCenterManager.common");
  const [state, formAction, isPending] = useActionState(
    saveTrustSectionAction,
    undefined,
  );
  const handleSubmit = usePreservedFormSubmit(formAction);
  useActionFeedback(state);

  useEffect(() => {
    if (state?.ok) {
      onDone();
    }
  }, [state, onDone]);

  const isNew = section === null;
  const formId = "trust-section-form";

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
        {section ? <input type="hidden" name="id" value={section.id} /> : null}
        <FormField
          label={translations("titleLabel")}
          htmlFor="section-title"
          error={trustCenterFieldError(state, "title")}
        >
          <Input
            id="section-title"
            name="title"
            defaultValue={section?.title ?? ""}
            required
          />
        </FormField>
        <FormField
          label={translations("body")}
          htmlFor="section-body"
          error={trustCenterFieldError(state, "body")}
        >
          <Textarea
            id="section-body"
            name="body"
            rows={10}
            defaultValue={section?.body ?? ""}
            placeholder={translations("bodyPlaceholder")}
          />
        </FormField>
        <div className="flex items-center gap-2">
          <Checkbox
            id="section-published"
            name="published"
            defaultChecked={section?.published ?? false}
          />
          <Label htmlFor="section-published">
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
