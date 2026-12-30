"use client";

import { useActionState, useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Save, Trash2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  type CertificationActionState,
  deleteCertificationAction,
  removeAttachmentAction,
  saveCertificationAction,
} from "@/lib/actions/certifications";
import {
  CERTIFICATION_STATUS_STYLES,
  certificationStatus,
} from "@/lib/schemas/certification";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { usePreservedFormSubmit } from "@/hooks/use-preserved-form-submit";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export type CertificationView = {
  id: string;
  name: string;
  issuer: string;
  issuedDate: string;
  expiresDate: string;
  notes: string;
  frameworkName: string;
};

type EditorTarget = CertificationView | "new";

const initialState: CertificationActionState = undefined;

function CertificationEditor({
  vendorId,
  target,
  attachments,
  frameworkOptions,
  onClose,
}: {
  vendorId: string;
  target: EditorTarget;
  attachments?: { id: string; fileName: string; displayName: string | null }[];
  frameworkOptions: { name: string }[];
  onClose: () => void;
}) {
  const isNew = target === "new";
  const certification = isNew ? null : target;
  const translations = useTranslations("Vendors.certifications.editor");
  const certificationTranslations = useTranslations("Vendors.certifications");
  const [state, formAction, isPending] = useActionState(
    saveCertificationAction,
    initialState,
  );
  const handleSubmit = usePreservedFormSubmit(formAction);
  const initialFrameworkName = certification?.frameworkName ?? "";
  const [complianceActionsEnabled, setComplianceActionsEnabled] = useState(
    Boolean(initialFrameworkName),
  );
  const [selectedFramework, setSelectedFramework] =
    useState(initialFrameworkName);
  const frameworkChoices =
    initialFrameworkName &&
    !frameworkOptions.some((option) => option.name === initialFrameworkName)
      ? [{ name: initialFrameworkName }, ...frameworkOptions]
      : frameworkOptions;
  useActionFeedback(state);

  useEffect(() => {
    if (state?.ok) {
      onClose();
    }
  }, [state, onClose]);

  return (
    <SheetContent className="w-full overflow-y-auto sm:max-w-md">
      <SheetHeader>
        <SheetTitle>
          {isNew ? translations("addTitle") : certification?.name}
        </SheetTitle>
        <SheetDescription>{translations("description")}</SheetDescription>
      </SheetHeader>
      <form
        id="certification-editor-form"
        onSubmit={handleSubmit}
        className="flex flex-1 flex-col gap-4 px-4"
      >
        <input type="hidden" name="vendorId" value={vendorId} />
        {!isNew ? (
          <input
            type="hidden"
            name="certificationId"
            value={certification?.id}
          />
        ) : null}
        <FormField label={translations("name")} htmlFor="certification-name">
          <Input
            id="certification-name"
            name="name"
            defaultValue={certification?.name ?? ""}
            placeholder={translations("namePlaceholder")}
            dir="auto"
            required
          />
        </FormField>
        <FormField
          label={translations("issuer")}
          htmlFor="certification-issuer"
        >
          <Input
            id="certification-issuer"
            name="issuer"
            defaultValue={certification?.issuer ?? ""}
            placeholder={translations("issuerPlaceholder")}
            dir="auto"
          />
        </FormField>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            label={translations("issued")}
            htmlFor="certification-issued"
          >
            <Input
              id="certification-issued"
              name="issuedDate"
              type="date"
              defaultValue={certification?.issuedDate ?? ""}
            />
          </FormField>
          <FormField
            label={translations("expires")}
            htmlFor="certification-expires"
          >
            <Input
              id="certification-expires"
              name="expiresDate"
              type="date"
              defaultValue={certification?.expiresDate ?? ""}
              required
            />
          </FormField>
        </div>
        <FormField label={translations("notes")} htmlFor="certification-notes">
          <Textarea
            id="certification-notes"
            name="notes"
            defaultValue={certification?.notes ?? ""}
            dir="auto"
            rows={3}
          />
        </FormField>

        <div className="flex items-start gap-2">
          <Checkbox
            id="compliance-actions"
            checked={complianceActionsEnabled}
            onCheckedChange={(checked) =>
              setComplianceActionsEnabled(Boolean(checked))
            }
            className="mt-0.5"
          />
          <div className="grid flex-1 gap-1.5">
            <Label
              htmlFor="compliance-actions"
              className="cursor-pointer text-xs font-normal"
            >
              {translations("complianceActions")}
            </Label>
            {complianceActionsEnabled ? (
              <Select
                name="frameworkName"
                value={selectedFramework || undefined}
                onValueChange={setSelectedFramework}
              >
                <SelectTrigger
                  className="h-7 text-xs"
                  aria-label={translations("selectFramework")}
                >
                  <SelectValue placeholder={translations("selectFramework")} />
                </SelectTrigger>
                <SelectContent>
                  {frameworkChoices.map((option) => (
                    <SelectItem key={option.name} value={option.name}>
                      {option.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}
          </div>
        </div>

        <FormField
          label={translations("attachment")}
          htmlFor="certification-file"
          helpText={translations("attachmentHint")}
        >
          <Input
            id="certification-file"
            name="attachmentFile"
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx"
          />
        </FormField>
        {state && !state.ok ? (
          <p className="text-destructive text-xs" role="alert">
            {state.message}
          </p>
        ) : null}
      </form>
      {attachments && attachments.length > 0 ? (
        <div className="border-t px-4 pt-4">
          <span className="text-xs font-medium">
            {translations("attachments")}
          </span>
          <div className="mt-2 flex flex-col gap-1.5">
            {attachments.map((attachment) => (
              <div
                key={attachment.id}
                className="flex items-center justify-between gap-2 rounded-md border p-2"
              >
                <a
                  href={`/api/attachments/${attachment.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary-text truncate rounded-sm text-xs underline-offset-4 hover:underline"
                >
                  {attachment.displayName ?? attachment.fileName} ↗
                </a>
                <form action={removeAttachmentAction}>
                  <input type="hidden" name="vendorId" value={vendorId} />
                  <input
                    type="hidden"
                    name="attachmentId"
                    value={attachment.id}
                  />
                  <Button
                    type="submit"
                    variant="ghost"
                    size="sm"
                    className="h-6 w-6 p-0"
                    aria-label={certificationTranslations("delete")}
                  >
                    <Trash2 aria-hidden="true" className="size-3.5" />
                  </Button>
                </form>
              </div>
            ))}
          </div>
        </div>
      ) : null}
      <SheetFooter className="px-4">
        <Button
          type="submit"
          form="certification-editor-form"
          disabled={isPending}
        >
          <Save aria-hidden="true" className="size-4" />
          {isPending ? translations("saving") : translations("save")}
        </Button>
        <Button type="button" variant="outline" onClick={onClose}>
          {translations("cancel")}
        </Button>
      </SheetFooter>
    </SheetContent>
  );
}

export function CertificationsManager({
  vendorId,
  certifications,
  attachments,
  canEdit,
  frameworkOptions,
}: {
  vendorId: string;
  certifications: CertificationView[];
  attachments: Map<
    string,
    { id: string; fileName: string; displayName: string | null }[]
  >;
  canEdit: boolean;
  frameworkOptions: { name: string }[];
}) {
  const [editing, setEditing] = useState<EditorTarget | null>(null);
  const translations = useTranslations("Vendors.certifications");
  const dateFormatter = useFormatter();

  const editingCertification =
    editing && editing !== "new"
      ? (certifications.find(
          (certification) => certification.id === editing.id,
        ) ?? null)
      : null;
  const isOpen = editing === "new" || editingCertification !== null;

  return (
    <div className="flex flex-col gap-3">
      {certifications.length === 0 ? (
        <EmptyState compact icon="badges" title={translations("empty")} />
      ) : (
        <div className="flex flex-col divide-y rounded-lg border">
          {certifications.map((certification) => {
            const status = certificationStatus(certification.expiresDate);
            const certificationAttachments =
              attachments.get(certification.id) ?? [];
            return (
              <div
                key={certification.id}
                className="flex flex-wrap items-center justify-between gap-2 p-3"
              >
                <div className="flex min-w-0 flex-col">
                  <span dir="auto" className="text-sm font-medium">
                    {certification.name}
                    {certification.issuer ? (
                      <span className="text-muted-foreground text-xs font-normal">
                        {" "}
                        · {certification.issuer}
                      </span>
                    ) : null}
                  </span>
                  <span className="text-muted-foreground text-xs">
                    {translations("expires", {
                      date: dateFormatter.dateTime(
                        new Date(`${certification.expiresDate}T00:00:00Z`),
                        {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                          timeZone: "UTC",
                        },
                      ),
                    })}
                  </span>
                  {certificationAttachments.map((attachment) => (
                    <a
                      key={attachment.id}
                      href={`/api/attachments/${attachment.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary-text mt-0.5 text-xs hover:underline"
                    >
                      {attachment.fileName} ↗
                    </a>
                  ))}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge className={CERTIFICATION_STATUS_STYLES[status]}>
                    {translations.has(`statuses.${status}`)
                      ? translations(`statuses.${status}`)
                      : status}
                  </Badge>
                  {canEdit ? (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setEditing(certification)}
                      >
                        {translations("edit")}
                      </Button>
                      <form
                        id={`delete-certification-${certification.id}`}
                        action={deleteCertificationAction}
                      >
                        <input
                          type="hidden"
                          name="certificationId"
                          value={certification.id}
                        />
                        <ConfirmDialog
                          title={translations("deleteTitle")}
                          description={translations("deleteDescription", {
                            name: certification.name,
                          })}
                          confirmLabel={translations("delete")}
                          formId={`delete-certification-${certification.id}`}
                        >
                          <Button type="button" size="sm" variant="ghost">
                            {translations("delete")}
                          </Button>
                        </ConfirmDialog>
                      </form>
                    </>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {canEdit ? (
        <div>
          <Button size="sm" variant="outline" onClick={() => setEditing("new")}>
            {translations("add")}
          </Button>
        </div>
      ) : null}

      <Sheet
        open={isOpen}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      >
        {isOpen ? (
          <CertificationEditor
            key={
              editing === "new" ? "new" : (editingCertification?.id ?? "new")
            }
            vendorId={vendorId}
            target={
              editing === "new"
                ? "new"
                : (editingCertification as CertificationView)
            }
            attachments={
              editing === "new"
                ? undefined
                : editingCertification
                  ? (attachments.get(editingCertification.id) ?? [])
                  : []
            }
            frameworkOptions={frameworkOptions}
            onClose={() => setEditing(null)}
          />
        ) : null}
      </Sheet>
    </div>
  );
}
