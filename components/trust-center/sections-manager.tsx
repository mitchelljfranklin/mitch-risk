"use client";

import { useEffect, useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { BookOpen, Plus, Save } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { trustCenterFieldError } from "@/lib/trust-center-form";
import {
  TrustCenterItemList,
  TrustCenterManagerItem,
} from "@/components/trust-center/manager-item";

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
  const publishedCount = sections.filter((section) => section.published).length;

  return (
    <SectionCard
      title={translations("cardTitle")}
      description={
        sections.length > 0
          ? commonTranslations("orderSummary", {
              published: publishedCount,
              total: sections.length,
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
        {sections.length === 0 ? (
          <EmptyState compact icon="sections" title={translations("empty")} />
        ) : (
          <TrustCenterItemList>
            {sections.map((section, index) => (
              <TrustCenterManagerItem
                key={section.id}
                icon={
                  <BookOpen
                    aria-hidden="true"
                    className="text-muted-foreground size-4"
                  />
                }
                title={section.title}
                badges={
                  section.published ? undefined : (
                    <Badge variant="secondary" className="text-xs">
                      {commonTranslations("draft")}
                    </Badge>
                  )
                }
                details={
                  section.body ? (
                    <p
                      dir="auto"
                      className="text-muted-foreground truncate text-xs"
                    >
                      {section.body.slice(0, 120)}
                    </p>
                  ) : undefined
                }
                isFirst={index === 0}
                isLast={index === sections.length - 1}
                itemId={section.id}
                moveAction={moveTrustSectionAction}
                moveUpLabel={commonTranslations("moveUp", {
                  name: section.title,
                })}
                moveDownLabel={commonTranslations("moveDown", {
                  name: section.title,
                })}
                editLabel={commonTranslations("edit")}
                onEdit={() => setEditing(section)}
                deleteFormId={`delete-trust-section-${section.id}`}
                deleteAction={deleteTrustSectionAction}
                deleteTitle={translations("deleteTitle")}
                deleteDescription={translations("deleteDescription", {
                  name: section.title,
                })}
                deleteAriaLabel={commonTranslations("deleteNamed", {
                  name: section.title,
                })}
              />
            ))}
          </TrustCenterItemList>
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
