"use client";

import { useActionState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Building2, RotateCcw, Save } from "lucide-react";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import { SettingsSection } from "@/components/settings-section";
import {
  type SavedVendorValues,
  type VendorFormState,
} from "@/lib/actions/vendors";
import { DATA_SENSITIVITIES, VENDOR_TIERS } from "@/lib/schemas/vendor";
import {
  UNASSIGNED_SELECT_VALUE,
  UNSPECIFIED_SELECT_VALUE,
} from "@/lib/select-values";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { useDirtyForm } from "@/hooks/use-dirty-form";
import { VendorAttachments } from "./vendor-attachments";

type VendorAction = (
  state: VendorFormState,
  formData: FormData,
) => Promise<VendorFormState>;

type VendorFormProps = {
  action: VendorAction;
  vendorId?: string;
  mode?: "create" | "edit";
  cancelHref?: string;
  sectionTitle: string;
  sectionDescription: string;
  owners: { id: string; name: string }[];
  attachments?: {
    id: string;
    fileName: string;
    displayName: string | null;
    sizeBytes: number;
    createdAt: string;
  }[];
  defaults?: SavedVendorValues;
};

const RISK_LEVELS = ["NONE", "LOW", "MEDIUM", "HIGH"] as const;

const initialState: VendorFormState = undefined;

type VendorFormValues = SavedVendorValues;

function buildVendorFormValues(defaults?: SavedVendorValues): VendorFormValues {
  return {
    name: defaults?.name ?? "",
    externalId: defaults?.externalId ?? "",
    contactName: defaults?.contactName ?? "",
    contactEmail: defaults?.contactEmail ?? "",
    tier: defaults?.tier || UNSPECIFIED_SELECT_VALUE,
    website: defaults?.website ?? "",
    ownerId: defaults?.ownerId || UNASSIGNED_SELECT_VALUE,
    dataSensitivity: defaults?.dataSensitivity || UNSPECIFIED_SELECT_VALUE,
    contractValue: defaults?.contractValue || UNSPECIFIED_SELECT_VALUE,
    geographicRisk: defaults?.geographicRisk || UNSPECIFIED_SELECT_VALUE,
    tags: defaults?.tags ?? "",
    serviceDescription: defaults?.serviceDescription ?? "",
    contractRenewalDate: defaults?.contractRenewalDate ?? "",
    notes: defaults?.notes ?? "",
  };
}

function areVendorValuesEqual(
  left: VendorFormValues,
  right: VendorFormValues,
): boolean {
  const fields = Object.keys(left) as (keyof VendorFormValues)[];
  return fields.every((field) => left[field] === right[field]);
}

function isVendorSuccessState(
  state: VendorFormState,
): state is Extract<VendorFormState, { ok: true }> {
  return Boolean(state && "ok" in state && state.ok);
}

function savedVendorValues(
  state: VendorFormState,
): VendorFormValues | undefined {
  if (!isVendorSuccessState(state) || !state.savedVendor) return undefined;
  return buildVendorFormValues(state.savedVendor);
}

export function VendorForm({
  action,
  vendorId,
  mode,
  cancelHref,
  sectionTitle,
  sectionDescription,
  owners,
  attachments,
  defaults,
}: VendorFormProps) {
  const translations = useTranslations("Vendors.form");
  const commonTranslations = useTranslations("Common");
  const [state, formAction, isPending] = useActionState(action, initialState);
  const { values, updateField, isDirty, handleSubmit, reset } = useDirtyForm({
    serverValues: buildVendorFormValues(defaults),
    state,
    formAction,
    areEqual: areVendorValuesEqual,
    isSuccessState: isVendorSuccessState,
    getCanonicalValues: savedVendorValues,
  });
  useActionFeedback(state);
  const resolvedCancelHref =
    cancelHref ?? (vendorId ? `/vendors/${vendorId}` : "/vendors");
  const isEdit = mode === "edit" || Boolean(vendorId);

  let submitLabel = translations("create");
  if (isPending) {
    submitLabel = translations("saving");
  } else if (isEdit) {
    submitLabel = translations("saveChanges");
  }

  return (
    <div className="flex flex-col gap-4">
      <SettingsSection
        icon={Building2}
        title={sectionTitle}
        description={sectionDescription}
      >
        <form
          id="vendor-edit-form"
          onSubmit={handleSubmit}
          className="flex flex-col gap-4"
        >
          {vendorId ? (
            <input type="hidden" name="vendorId" value={vendorId} />
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={translations("vendorName")} htmlFor="name">
              <Input
                id="name"
                name="name"
                value={values.name}
                onChange={(event) => updateField("name", event.target.value)}
                dir="auto"
                required
              />
            </FormField>
            <FormField
              label={translations("externalId")}
              htmlFor="externalId"
              helpText={translations("externalIdHint")}
            >
              <Input
                id="externalId"
                name="externalId"
                placeholder={translations("externalIdPlaceholder")}
                value={values.externalId}
                onChange={(event) =>
                  updateField("externalId", event.target.value)
                }
                dir="auto"
              />
            </FormField>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label={translations("contactName")}
              htmlFor="contactName"
            >
              <Input
                id="contactName"
                name="contactName"
                value={values.contactName}
                onChange={(event) =>
                  updateField("contactName", event.target.value)
                }
                dir="auto"
              />
            </FormField>
            <FormField
              label={translations("contactEmail")}
              htmlFor="contactEmail"
            >
              <Input
                id="contactEmail"
                name="contactEmail"
                type="email"
                value={values.contactEmail}
                onChange={(event) =>
                  updateField("contactEmail", event.target.value)
                }
                dir="auto"
                required
              />
            </FormField>
          </div>
          <Separator className="my-1" />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={translations("tier")} htmlFor="tier">
              {(controlProps) => (
                <Select
                  name="tier"
                  value={values.tier}
                  onValueChange={(value) => updateField("tier", value)}
                >
                  <SelectTrigger id={controlProps.id}>
                    <SelectValue placeholder={translations("unspecified")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={UNSPECIFIED_SELECT_VALUE}>
                      {translations("unspecified")}
                    </SelectItem>
                    {VENDOR_TIERS.map((tier) => (
                      <SelectItem key={tier} value={tier}>
                        {commonTranslations(`tiers.${tier}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </FormField>
            <FormField label={translations("website")} htmlFor="website">
              <Input
                id="website"
                name="website"
                value={values.website}
                onChange={(event) => updateField("website", event.target.value)}
              />
            </FormField>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={translations("riskOwner")} htmlFor="ownerId">
              {(controlProps) => (
                <Select
                  name="ownerId"
                  value={values.ownerId}
                  onValueChange={(value) => updateField("ownerId", value)}
                >
                  <SelectTrigger id={controlProps.id}>
                    <SelectValue placeholder={translations("unassigned")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={UNASSIGNED_SELECT_VALUE}>
                      {translations("unassigned")}
                    </SelectItem>
                    {owners.map((owner) => (
                      <SelectItem key={owner.id} value={owner.id}>
                        {owner.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </FormField>
            <FormField
              label={translations("dataSensitivity")}
              htmlFor="dataSensitivity"
            >
              {(controlProps) => (
                <Select
                  name="dataSensitivity"
                  value={values.dataSensitivity}
                  onValueChange={(value) =>
                    updateField("dataSensitivity", value)
                  }
                >
                  <SelectTrigger id={controlProps.id}>
                    <SelectValue placeholder={translations("unspecified")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={UNSPECIFIED_SELECT_VALUE}>
                      {translations("unspecified")}
                    </SelectItem>
                    {DATA_SENSITIVITIES.map((level) => (
                      <SelectItem key={level} value={level}>
                        {translations(`dataSensitivities.${level}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </FormField>
            <FormField
              label={translations("contractValue")}
              htmlFor="contractValue"
            >
              {(controlProps) => (
                <Select
                  name="contractValue"
                  value={values.contractValue}
                  onValueChange={(value) => updateField("contractValue", value)}
                >
                  <SelectTrigger id={controlProps.id}>
                    <SelectValue placeholder={translations("unspecified")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={UNSPECIFIED_SELECT_VALUE}>
                      {translations("unspecified")}
                    </SelectItem>
                    {RISK_LEVELS.map((level) => (
                      <SelectItem key={level} value={level}>
                        {translations(`levels.${level}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </FormField>
            <FormField
              label={translations("geographicRisk")}
              htmlFor="geographicRisk"
            >
              {(controlProps) => (
                <Select
                  name="geographicRisk"
                  value={values.geographicRisk}
                  onValueChange={(value) =>
                    updateField("geographicRisk", value)
                  }
                >
                  <SelectTrigger id={controlProps.id}>
                    <SelectValue placeholder={translations("unspecified")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={UNSPECIFIED_SELECT_VALUE}>
                      {translations("unspecified")}
                    </SelectItem>
                    {RISK_LEVELS.map((level) => (
                      <SelectItem key={level} value={level}>
                        {translations(`levels.${level}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </FormField>
            <FormField
              label={translations("tags")}
              htmlFor="tags"
              helpText={translations("tagsHint")}
              className="sm:col-span-2"
            >
              <Input
                id="tags"
                name="tags"
                placeholder={translations("tagsPlaceholder")}
                value={values.tags}
                onChange={(event) => updateField("tags", event.target.value)}
                dir="auto"
              />
            </FormField>
          </div>
          <Separator className="my-1" />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label={translations("serviceProvided")}
              htmlFor="serviceDescription"
            >
              <Input
                id="serviceDescription"
                name="serviceDescription"
                placeholder={translations("servicePlaceholder")}
                value={values.serviceDescription}
                onChange={(event) =>
                  updateField("serviceDescription", event.target.value)
                }
                dir="auto"
              />
            </FormField>
            <FormField
              label={translations("contractRenewalDate")}
              htmlFor="contractRenewalDate"
            >
              <Input
                id="contractRenewalDate"
                name="contractRenewalDate"
                type="date"
                value={values.contractRenewalDate}
                onChange={(event) =>
                  updateField("contractRenewalDate", event.target.value)
                }
              />
            </FormField>
          </div>
          <Separator className="my-1" />
          <FormField label={translations("notes")} htmlFor="notes">
            <Textarea
              id="notes"
              name="notes"
              value={values.notes}
              onChange={(event) => updateField("notes", event.target.value)}
              dir="auto"
              rows={4}
            />
          </FormField>
          {state && "error" in state ? (
            <p className="text-destructive text-sm" role="alert">
              {state.error}
            </p>
          ) : null}
        </form>
        {isEdit && vendorId ? (
          <div className="rounded-lg border p-4">
            <VendorAttachments vendorId={vendorId} attachments={attachments} />
          </div>
        ) : null}
      </SettingsSection>
      <div className="border-border/60 bg-card/95 sticky bottom-2 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 shadow-sm backdrop-blur">
        <span className="text-sm font-medium" role="status" aria-live="polite">
          {isDirty ? translations("dirty") : translations("clean")}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!isDirty || isPending}
            onClick={reset}
          >
            <RotateCcw aria-hidden="true" className="size-4" />
            {translations("resetChanges")}
          </Button>
          <Button
            type="submit"
            form="vendor-edit-form"
            disabled={isPending}
            size="sm"
          >
            <Save aria-hidden="true" className="size-4" />
            {submitLabel}
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={resolvedCancelHref}>{translations("cancel")}</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
