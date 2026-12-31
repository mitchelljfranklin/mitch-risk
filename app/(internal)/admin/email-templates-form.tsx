"use client";

import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
} from "react";
import { useTranslations } from "next-intl";
import { RotateCcw, Save, Send } from "lucide-react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { InfoCallout } from "@/components/info-callout";
import { SectionCard } from "@/components/section-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { usePreservedFormSubmit } from "@/hooks/use-preserved-form-submit";
import {
  DEFAULT_EMAIL_TEMPLATE_TYPE,
  EMAIL_TEMPLATE_DEFINITIONS,
  EMAIL_TEMPLATE_GROUPS,
  applySampleEmailTemplateData,
  insertEmailTokenAtSelection,
  type EmailTemplateDefinition,
  type EmailTemplateGroup,
  type EmailTemplateType,
} from "@/lib/settings/email-templates";
import { type EmailTemplateSettings } from "@/lib/settings/schema";
import {
  resetEmailTemplateAction,
  saveEmailTemplateAction,
  sendEmailTemplateSampleAction,
  type SettingsActionState,
} from "./actions";

const EMAIL_PREVIEW_PATH = "/api/settings/email-preview";

type EmailTemplatesFormProps = {
  templates: EmailTemplateSettings;
  organizationName: string;
  initialTemplate?: EmailTemplateType;
};

function definitionsInGroup(
  group: EmailTemplateGroup,
): EmailTemplateDefinition[] {
  return EMAIL_TEMPLATE_DEFINITIONS.filter(
    (definition) => definition.group === group,
  );
}

function getTemplateDefinitionOrThrow(
  type: EmailTemplateType,
): EmailTemplateDefinition {
  const definition = EMAIL_TEMPLATE_DEFINITIONS.find(
    (candidate) => candidate.type === type,
  );
  if (!definition) {
    throw new Error(`Unknown email template type: ${type}`);
  }
  return definition;
}

function actionFieldError(
  state: SettingsActionState,
  field: string,
): string | undefined {
  if (!state || state.ok || state.field !== field) {
    return undefined;
  }
  return state.message;
}

export function EmailTemplatesForm({
  templates,
  organizationName,
  initialTemplate,
}: EmailTemplatesFormProps) {
  const translations = useTranslations("Admin.templates");
  const [selectedType, setSelectedType] = useState<EmailTemplateType>(
    initialTemplate ?? DEFAULT_EMAIL_TEMPLATE_TYPE,
  );
  const [dirty, setDirty] = useState(false);
  const [pendingSwitch, setPendingSwitch] = useState<EmailTemplateType | null>(
    null,
  );
  const fingerprint = JSON.stringify(templates);

  function selectTemplate(type: EmailTemplateType) {
    if (type === selectedType) {
      return;
    }
    if (dirty) {
      setPendingSwitch(type);
      return;
    }
    setSelectedType(type);
    setDirty(false);
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)] lg:items-start">
      <SectionCard
        title={translations("pickerTitle")}
        description={translations("pickerHint")}
      >
        <nav
          aria-label={translations("pickerTitle")}
          className="flex flex-col gap-4"
        >
          {EMAIL_TEMPLATE_GROUPS.map((group) => (
            <div key={group} className="flex flex-col gap-1.5">
              <p className="text-muted-foreground font-subtext tracking-label text-xs font-bold uppercase">
                {translations(`groups.${group}`)}
              </p>
              <ul className="flex flex-col gap-1">
                {definitionsInGroup(group).map((definition) => {
                  const isSelected = definition.type === selectedType;
                  return (
                    <li key={definition.type}>
                      <button
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => selectTemplate(definition.type)}
                        className={
                          isSelected
                            ? "bg-primary/10 text-primary-text focus-visible:ring-ring/50 w-full rounded-lg px-3 py-2 text-start text-sm font-semibold outline-none focus-visible:ring-2"
                            : "hover:bg-accent focus-visible:ring-ring/50 text-muted-foreground w-full rounded-lg px-3 py-2 text-start text-sm outline-none focus-visible:ring-2"
                        }
                      >
                        {translations(`templateTypes.${definition.type}.label`)}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
      </SectionCard>

      <EmailTemplateEditor
        key={`${fingerprint}:${selectedType}`}
        definition={getTemplateDefinitionOrThrow(selectedType)}
        templates={templates}
        organizationName={organizationName}
        onDirtyChange={setDirty}
      />

      <ConfirmDialog
        open={pendingSwitch !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPendingSwitch(null);
          }
        }}
        title={translations("unsavedSwitchTitle")}
        description={translations("unsavedSwitch")}
        confirmLabel={translations("unsavedSwitchConfirm")}
        variant="default"
        onConfirm={() => {
          if (pendingSwitch) {
            setSelectedType(pendingSwitch);
            setDirty(false);
          }
          setPendingSwitch(null);
        }}
      />
    </div>
  );
}

type EmailTemplateEditorProps = {
  definition: EmailTemplateDefinition;
  templates: EmailTemplateSettings;
  organizationName: string;
  onDirtyChange: (dirty: boolean) => void;
};

function EmailTemplateEditor({
  definition,
  templates,
  organizationName,
  onDirtyChange,
}: EmailTemplateEditorProps) {
  const translations = useTranslations("Admin.templates");
  const [subject, setSubject] = useState(() =>
    String(templates[definition.subjectField] ?? ""),
  );
  const [body, setBody] = useState(() =>
    String(templates[definition.bodyField] ?? ""),
  );
  const [lastFocused, setLastFocused] = useState<"subject" | "body">("body");
  const subjectRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  const [saveState, saveAction, isSaving] = useActionState<
    SettingsActionState,
    FormData
  >(saveEmailTemplateAction, undefined);
  const [resetState, resetAction, isResetting] = useActionState<
    SettingsActionState,
    FormData
  >(resetEmailTemplateAction, undefined);
  const [sampleState, sampleAction, isSendingSample] = useActionState<
    SettingsActionState,
    FormData
  >(sendEmailTemplateSampleAction, undefined);
  useActionFeedback(saveState);
  useActionFeedback(resetState);
  useActionFeedback(sampleState);

  const handleSaveSubmit = usePreservedFormSubmit(saveAction);
  const handleSampleSubmit = usePreservedFormSubmit(sampleAction);

  const dirty =
    subject !== String(templates[definition.subjectField] ?? "") ||
    body !== String(templates[definition.bodyField] ?? "");

  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);

  useEffect(() => {
    return () => onDirtyChange(false);
  }, [onDirtyChange]);

  function insertToken(token: string) {
    const target =
      lastFocused === "subject" ? subjectRef.current : bodyRef.current;
    const currentValue = lastFocused === "subject" ? subject : body;
    const selectionStart = target?.selectionStart ?? currentValue.length;
    const selectionEnd = target?.selectionEnd ?? currentValue.length;
    const result = insertEmailTokenAtSelection(
      currentValue,
      token,
      selectionStart,
      selectionEnd,
    );
    if (lastFocused === "subject") {
      setSubject(result.value);
    } else {
      setBody(result.value);
    }
    window.requestAnimationFrame(() => {
      target?.focus();
      target?.setSelectionRange(result.cursor, result.cursor);
    });
  }

  function confirmReset() {
    const resetFormData = new FormData();
    resetFormData.set("type", definition.type);
    startTransition(() => resetAction(resetFormData));
  }

  const templateLabel = translations(`templateTypes.${definition.type}.label`);
  const templateDescription = translations(
    `templateTypes.${definition.type}.description`,
  );
  const tokenList = definition.tokens.map((token) => `{{${token}}}`).join(", ");
  const previewSubject = applySampleEmailTemplateData(subject, {
    appName: organizationName,
  });
  const previewBody = applySampleEmailTemplateData(body, {
    appName: organizationName,
  });

  return (
    <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start">
      <div className="flex min-w-0 flex-col gap-4">
        <form onSubmit={handleSaveSubmit}>
          <SectionCard
            title={templateLabel}
            description={templateDescription}
            actions={
              <Badge variant="secondary">
                {translations(`groups.${definition.group}`)}
              </Badge>
            }
          >
            <div className="flex flex-col gap-4">
              <FormField
                label={translations("subject")}
                htmlFor="template-subject"
                error={actionFieldError(saveState, "subject")}
              >
                <Input
                  ref={subjectRef}
                  id="template-subject"
                  name="subject"
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                  onFocus={() => setLastFocused("subject")}
                  required
                />
              </FormField>
              <FormField
                label={translations("body")}
                htmlFor="template-body"
                helpText={translations("editorHint", { tokens: tokenList })}
                error={actionFieldError(saveState, "body")}
              >
                <Textarea
                  ref={bodyRef}
                  id="template-body"
                  name="body"
                  rows={12}
                  value={body}
                  onChange={(event) => setBody(event.target.value)}
                  onFocus={() => setLastFocused("body")}
                  required
                />
              </FormField>

              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold">
                    {translations("tokenTitle")}
                  </p>
                  <span
                    className="text-muted-foreground text-xs"
                    aria-live="polite"
                  >
                    {translations("tokenTarget", {
                      field:
                        lastFocused === "subject"
                          ? translations("subject")
                          : translations("body"),
                    })}
                  </span>
                </div>
                <p className="text-muted-foreground text-xs">
                  {translations("tokenHint")}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {definition.tokens.map((token) => (
                    <Button
                      key={token}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="font-mono text-xs"
                      onClick={() => insertToken(token)}
                    >
                      {`{{${token}}}`}
                    </Button>
                  ))}
                </div>
              </div>

              <input type="hidden" name="type" value={definition.type} />
              <div className="border-border/60 flex flex-wrap items-center justify-end gap-2 border-t pt-4">
                <ConfirmDialog
                  title={translations("resetTitle")}
                  description={translations("resetDescription", {
                    name: templateLabel,
                  })}
                  confirmLabel={translations("reset")}
                  variant="default"
                  confirmDisabled={isResetting || isSaving}
                  onConfirm={confirmReset}
                >
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={isResetting || isSaving}
                  >
                    <RotateCcw aria-hidden="true" className="size-4" />
                    {isResetting
                      ? translations("resetting")
                      : translations("resetToDefault")}
                  </Button>
                </ConfirmDialog>
                <Button type="submit" disabled={isSaving}>
                  <Save aria-hidden="true" className="size-4" />
                  {isSaving
                    ? translations("savingChanges")
                    : translations("saveChanges")}
                </Button>
              </div>
            </div>
          </SectionCard>
        </form>

        <form onSubmit={handleSampleSubmit}>
          <SectionCard
            title={translations("sampleTitle")}
            description={translations("sampleHint")}
          >
            <div className="flex max-w-xl flex-col gap-3">
              <InfoCallout tone="info">
                {translations("sampleFor", { name: templateLabel })}
              </InfoCallout>
              <p className="text-muted-foreground text-xs">
                {translations("sampleSavedNote")}
              </p>
              <input type="hidden" name="type" value={definition.type} />
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-0 flex-1">
                  <FormField
                    label={translations("recipient")}
                    htmlFor={`sample-recipient-${definition.type}`}
                    error={actionFieldError(sampleState, "recipient")}
                  >
                    <Input
                      id={`sample-recipient-${definition.type}`}
                      name="recipient"
                      type="email"
                      placeholder={translations("recipientPlaceholder")}
                      required
                    />
                  </FormField>
                </div>
                <Button
                  type="submit"
                  variant="outline"
                  disabled={isSendingSample}
                >
                  <Send aria-hidden="true" className="size-4" />
                  {isSendingSample
                    ? translations("sending")
                    : translations("send")}
                </Button>
              </div>
            </div>
          </SectionCard>
        </form>
      </div>

      <aside className="min-w-0">
        <SectionCard
          title={translations("previewTitle")}
          description={translations("previewDescription")}
        >
          <div className="flex flex-col gap-4 text-sm">
            <div className="flex flex-col gap-1">
              <p className="text-muted-foreground font-subtext tracking-label text-xs font-bold uppercase">
                {translations("previewSubject")}
              </p>
              <p className="font-semibold break-words" dir="auto">
                {previewSubject}
              </p>
            </div>
            <div className="flex flex-col gap-1">
              <p className="text-muted-foreground font-subtext tracking-label text-xs font-bold uppercase">
                {translations("previewBody")}
              </p>
              <p
                className="bg-muted/40 border-border/60 rounded-lg border p-3 break-words whitespace-pre-wrap"
                dir="auto"
              >
                {previewBody}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="self-start"
              onClick={() =>
                window.open(
                  `${EMAIL_PREVIEW_PATH}?templateType=${encodeURIComponent(definition.type)}`,
                  "_blank",
                  "noopener,noreferrer",
                )
              }
            >
              {translations("preview")}
            </Button>
          </div>
        </SectionCard>
      </aside>
    </div>
  );
}
