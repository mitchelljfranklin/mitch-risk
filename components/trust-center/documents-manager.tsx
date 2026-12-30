"use client";

import { useEffect, useActionState, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import {
  ChevronDown,
  ChevronUp,
  FileText,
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
  deleteTrustDocumentAction,
  moveTrustDocumentAction,
  saveTrustDocumentAction,
} from "@/lib/actions/trust-center";
import { TRUST_CENTER_DOCUMENT_CATEGORIES } from "@/lib/schemas/trust-center";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { usePreservedFormSubmit } from "@/hooks/use-preserved-form-submit";
import {
  TRUST_CENTER_DELETE_BUTTON_CLASSES,
  trustCenterFieldError,
} from "@/lib/trust-center-form";

export type TrustDocumentView = {
  id: string;
  title: string;
  description: string;
  category: string;
  published: boolean;
  file: {
    attachmentId: string;
    fileName: string;
    sizeBytes: number;
  } | null;
};

type DocumentsManagerProps = {
  documents: TrustDocumentView[];
};

export function DocumentsManager({ documents }: DocumentsManagerProps) {
  const translations = useTranslations("TrustCenterManager.documents");
  const commonTranslations = useTranslations("TrustCenterManager.common");
  const formatter = useFormatter();
  const [editing, setEditing] = useState<"new" | TrustDocumentView | null>(
    null,
  );

  function formatSize(bytes: number): string {
    if (bytes < 1024) {
      return formatter.number(bytes, {
        style: "unit",
        unit: "byte",
        unitDisplay: "short",
        maximumFractionDigits: 0,
      });
    }
    if (bytes < 1024 * 1024) {
      return formatter.number(bytes / 1024, {
        style: "unit",
        unit: "kilobyte",
        unitDisplay: "short",
        maximumFractionDigits: 0,
      });
    }
    return formatter.number(bytes / (1024 * 1024), {
      style: "unit",
      unit: "megabyte",
      unitDisplay: "short",
      maximumFractionDigits: 1,
    });
  }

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
        {documents.length === 0 ? (
          <EmptyState compact icon="documents" title={translations("empty")} />
        ) : (
          <div className="flex flex-col divide-y rounded-lg border">
            {documents.map((document, index) => {
              const isFirst = index === 0;
              const isLast = index === documents.length - 1;
              return (
                <div
                  key={document.id}
                  className="flex items-start justify-between gap-2 p-3"
                >
                  <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex items-center gap-2">
                      <FileText
                        aria-hidden="true"
                        className="text-muted-foreground size-4"
                      />
                      <span dir="auto" className="truncate text-sm font-medium">
                        {document.title}
                      </span>
                      <Badge variant="secondary" className="text-xs">
                        {translations(`categories.${document.category}`)}
                      </Badge>
                      {document.published ? null : (
                        <Badge variant="secondary" className="text-xs">
                          {commonTranslations("draft")}
                        </Badge>
                      )}
                    </div>
                    {document.description ? (
                      <p
                        dir="auto"
                        className="text-muted-foreground truncate text-xs"
                      >
                        {document.description}
                      </p>
                    ) : null}
                    <p className="text-muted-foreground text-xs">
                      {document.file
                        ? `${document.file.fileName} · ${formatSize(document.file.sizeBytes)}`
                        : translations("noFile")}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <form
                      action={moveTrustDocumentAction}
                      className="flex flex-col"
                    >
                      <input type="hidden" name="id" value={document.id} />
                      <Button
                        type="submit"
                        name="direction"
                        value="up"
                        variant="ghost"
                        size="icon-xs"
                        disabled={isFirst}
                        aria-label={commonTranslations("moveUp", {
                          name: document.title,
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
                          name: document.title,
                        })}
                      >
                        <ChevronDown aria-hidden="true" className="size-3.5" />
                      </Button>
                    </form>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setEditing(document)}
                    >
                      <Pencil aria-hidden="true" className="size-4" />
                      {commonTranslations("edit")}
                    </Button>
                    <form
                      id={`delete-trust-document-${document.id}`}
                      action={deleteTrustDocumentAction}
                    >
                      <input type="hidden" name="id" value={document.id} />
                      <ConfirmDialog
                        title={translations("deleteTitle")}
                        description={translations("deleteDescription", {
                          name: document.title,
                        })}
                        formId={`delete-trust-document-${document.id}`}
                      >
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className={TRUST_CENTER_DELETE_BUTTON_CLASSES}
                          aria-label={commonTranslations("deleteNamed", {
                            name: document.title,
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
          <DocumentEditor
            key={editing === "new" ? "new" : editing.id}
            document={editing === "new" ? null : editing}
            onDone={() => setEditing(null)}
          />
        ) : null}
      </Sheet>
    </SectionCard>
  );
}

function DocumentEditor({
  document,
  onDone,
}: {
  document: TrustDocumentView | null;
  onDone: () => void;
}) {
  const translations = useTranslations("TrustCenterManager.documents");
  const commonTranslations = useTranslations("TrustCenterManager.common");
  const [state, formAction, isPending] = useActionState(
    saveTrustDocumentAction,
    undefined,
  );
  const handleSubmit = usePreservedFormSubmit(formAction);
  useActionFeedback(state);

  useEffect(() => {
    if (state?.ok) {
      onDone();
    }
  }, [state, onDone]);

  const isNew = document === null;
  const formId = "trust-document-form";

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
        {document ? (
          <input type="hidden" name="id" value={document.id} />
        ) : null}
        <FormField
          label={translations("titleLabel")}
          htmlFor="document-title"
          error={trustCenterFieldError(state, "title")}
        >
          <Input
            id="document-title"
            name="title"
            defaultValue={document?.title ?? ""}
            required
          />
        </FormField>
        <FormField
          label={translations("description")}
          htmlFor="document-description"
          error={trustCenterFieldError(state, "description")}
        >
          <Textarea
            id="document-description"
            name="description"
            rows={2}
            defaultValue={document?.description ?? ""}
            placeholder={translations("descriptionPlaceholder")}
          />
        </FormField>
        <FormField
          label={translations("category")}
          htmlFor="document-category"
          error={trustCenterFieldError(state, "category")}
        >
          {(controlProps) => (
            <Select
              name="category"
              defaultValue={document?.category ?? "OTHER"}
            >
              <SelectTrigger {...controlProps}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TRUST_CENTER_DOCUMENT_CATEGORIES.map((category) => (
                  <SelectItem key={category} value={category}>
                    {translations(`categories.${category}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </FormField>
        <FormField
          label={
            document?.file ? translations("replaceFile") : translations("file")
          }
          htmlFor="document-file"
          helpText={
            <>
              {translations("fileHint")}
              {document?.file
                ? translations("fileHintCurrent", {
                    fileName: document.file.fileName,
                  })
                : ""}
            </>
          }
          error={trustCenterFieldError(state, "file")}
        >
          <Input
            id="document-file"
            name="file"
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx"
            required={!document?.file}
          />
        </FormField>
        <div className="flex items-center gap-2">
          <Checkbox
            id="document-published"
            name="published"
            defaultChecked={document?.published ?? false}
          />
          <Label htmlFor="document-published">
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
