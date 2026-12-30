"use client";

import { useEffect, useState } from "react";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import MDEditor, { commands } from "@uiw/react-md-editor";
import { Save } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  EMAIL_TEMPLATE_DEFINITIONS,
  type EmailTemplateDefinition,
  type EmailTemplateType,
} from "@/lib/settings/email-templates";
import { type EmailTemplateSettings } from "@/lib/settings/schema";
import {
  type SettingsActionState,
  resetEmailTemplateAction,
  saveEmailTemplateAction,
} from "./actions";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { usePreservedFormSubmit } from "@/hooks/use-preserved-form-submit";

const initialState: SettingsActionState = undefined;

const TEMPLATE_TOKENS =
  "{{vendorName}}, {{assessmentTitle}}, {{portalUrl}}, {{dueDate}}, {{reviewerName}}, {{assessmentUrl}}, {{portalPassword}}, {{message}}, {{appName}}, {{resetUrl}}, {{expiresIn}}, {{itemName}}, {{expiresDate}}, {{vendorUrl}}";

function TemplateEditorSheet({
  definition,
  subject,
  body,
  onClose,
}: {
  definition: EmailTemplateDefinition;
  subject: string;
  body: string;
  onClose: () => void;
}) {
  const translations = useTranslations("Admin.email");
  const templateLabel = translations.has(
    `templateTypes.${definition.type}.label`,
  )
    ? translations(`templateTypes.${definition.type}.label`)
    : definition.label;
  const templateDescription = translations.has(
    `templateTypes.${definition.type}.description`,
  )
    ? translations(`templateTypes.${definition.type}.description`)
    : definition.description;
  const [saveState, saveAction, isSaving] = useActionState(
    saveEmailTemplateAction,
    initialState,
  );
  const [resetState, resetAction, isResetting] = useActionState(
    resetEmailTemplateAction,
    initialState,
  );
  const [liveBody, setLiveBody] = useState(body);
  useActionFeedback(saveState);
  useActionFeedback(resetState);
  const handleSaveSubmit = usePreservedFormSubmit(saveAction);

  function fieldError(field: string): string | undefined {
    if (!saveState || saveState.ok || saveState.field !== field) {
      return undefined;
    }
    return saveState.message;
  }

  useEffect(() => {
    if (saveState?.ok || resetState?.ok) {
      onClose();
    }
  }, [saveState, resetState, onClose]);

  const resetFormId = `reset-template-${definition.type}`;

  return (
    <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
      <SheetHeader>
        <SheetTitle>{templateLabel}</SheetTitle>
        <SheetDescription>{templateDescription}</SheetDescription>
      </SheetHeader>

      <form
        onSubmit={handleSaveSubmit}
        className="flex flex-1 flex-col gap-4 px-4"
      >
        <input type="hidden" name="type" value={definition.type} />
        <FormField
          label={translations("subject")}
          htmlFor="template-subject"
          error={fieldError("subject")}
        >
          <Input
            id="template-subject"
            name="subject"
            defaultValue={subject}
            required
          />
        </FormField>
        <FormField
          label={translations("body")}
          htmlFor="template-body"
          helpText={translations("editorHint", { tokens: TEMPLATE_TOKENS })}
          error={fieldError("body")}
        >
          {(controlProps) => (
            <>
              <input type="hidden" name="body" value={liveBody} />
              <MDEditor
                value={liveBody}
                onChange={(value) => setLiveBody(value ?? "")}
                preview="edit"
                height={300}
                visibleDragbar={false}
                textareaProps={controlProps}
                extraCommands={[commands.codeEdit, commands.codePreview]}
                commandsFilter={(cmd) => {
                  const name = cmd.name ?? "";
                  if (
                    ["fullscreen", "code", "code-block", "comment"].includes(
                      name,
                    )
                  ) {
                    return false;
                  }
                  return cmd;
                }}
              />
            </>
          )}
        </FormField>

        <SheetFooter className="px-0">
          <Button type="submit" disabled={isSaving}>
            <Save aria-hidden="true" className="size-4" />
            {isSaving
              ? translations("savingChanges")
              : translations("saveChanges")}
          </Button>
          <ConfirmDialog
            title={translations("resetTitle")}
            description={translations("resetDescription", {
              name: templateLabel,
            })}
            confirmLabel={translations("reset")}
            variant="default"
            formId={resetFormId}
          >
            <Button type="button" variant="outline" disabled={isResetting}>
              {isResetting
                ? translations("resetting")
                : translations("resetToDefault")}
            </Button>
          </ConfirmDialog>
          <Button type="button" variant="outline" onClick={onClose}>
            {translations("cancel")}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              window.open(
                `/api/settings/email-preview?templateType=${definition.type}`,
                "_blank",
              )
            }
          >
            {translations("preview")}
          </Button>
        </SheetFooter>
      </form>

      <form id={resetFormId} action={resetAction} className="hidden">
        <input type="hidden" name="type" value={definition.type} />
      </form>
    </SheetContent>
  );
}

export function TemplatesManager({
  templates,
}: {
  templates: EmailTemplateSettings;
}) {
  const translations = useTranslations("Admin.email");
  const [editing, setEditing] = useState<EmailTemplateType | null>(null);
  const activeDefinition = editing
    ? EMAIL_TEMPLATE_DEFINITIONS.find(
        (definition) => definition.type === editing,
      )
    : undefined;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col divide-y rounded-lg border">
        {EMAIL_TEMPLATE_DEFINITIONS.map((definition) => (
          <button
            key={definition.type}
            type="button"
            onClick={() => setEditing(definition.type)}
            className="hover:bg-muted/50 flex flex-col items-start gap-1 p-3 text-start"
          >
            <span className="text-sm font-medium">
              {translations.has(`templateTypes.${definition.type}.label`)
                ? translations(`templateTypes.${definition.type}.label`)
                : definition.label}
            </span>
            <span className="text-muted-foreground text-xs">
              {translations.has(`templateTypes.${definition.type}.description`)
                ? translations(`templateTypes.${definition.type}.description`)
                : definition.description}
            </span>
            <span className="text-muted-foreground w-full truncate text-xs italic">
              {templates[definition.subjectField]}
            </span>
          </button>
        ))}
      </div>

      <Sheet
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      >
        {activeDefinition ? (
          <TemplateEditorSheet
            key={activeDefinition.type}
            definition={activeDefinition}
            subject={templates[activeDefinition.subjectField]}
            body={templates[activeDefinition.bodyField]}
            onClose={() => setEditing(null)}
          />
        ) : null}
      </Sheet>
    </div>
  );
}
