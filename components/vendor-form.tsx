"use client";

import { useActionState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Save } from "lucide-react";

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
import { type VendorFormState } from "@/lib/actions/vendors";
import { DATA_SENSITIVITIES, VENDOR_TIERS } from "@/lib/schemas/vendor";
import {
  UNASSIGNED_SELECT_VALUE,
  UNSPECIFIED_SELECT_VALUE,
} from "@/lib/select-values";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { usePreservedFormSubmit } from "@/hooks/use-preserved-form-submit";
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
  owners: { id: string; name: string }[];
  attachments?: {
    id: string;
    fileName: string;
    displayName: string | null;
    sizeBytes: number;
    createdAt: string;
  }[];
  defaults?: {
    name: string;
    externalId: string;
    contactName: string;
    contactEmail: string;
    tier: string;
    website: string;
    notes: string;
    serviceDescription: string;
    dataSensitivity: string;
    contractRenewalDate: string;
    contractValue: string;
    geographicRisk: string;
    tags: string;
    ownerId: string;
  };
};

const RISK_LEVELS = ["NONE", "LOW", "MEDIUM", "HIGH"] as const;

const initialState: VendorFormState = undefined;

export function VendorForm({
  action,
  vendorId,
  mode,
  cancelHref,
  owners,
  attachments,
  defaults,
}: VendorFormProps) {
  const translations = useTranslations("Vendors.form");
  const commonTranslations = useTranslations("Common");
  const [state, formAction, isPending] = useActionState(action, initialState);
  const handleSubmit = usePreservedFormSubmit(formAction);
  useActionFeedback(state);
  const formKey = defaults ? JSON.stringify(defaults) : "new";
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
    <>
      <form
        key={formKey}
        id="vendor-edit-form"
        onSubmit={handleSubmit}
        className="grid gap-4"
      >
        {vendorId ? (
          <input type="hidden" name="vendorId" value={vendorId} />
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label={translations("vendorName")} htmlFor="name">
            <Input
              id="name"
              name="name"
              defaultValue={defaults?.name}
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
              defaultValue={defaults?.externalId}
              dir="auto"
            />
          </FormField>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label={translations("contactName")} htmlFor="contactName">
            <Input
              id="contactName"
              name="contactName"
              defaultValue={defaults?.contactName}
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
              defaultValue={defaults?.contactEmail}
              dir="auto"
              required
            />
          </FormField>
        </div>
        <Separator className="my-1" />
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label={translations("tier")} htmlFor="tier">
            {(controlProps) => (
              <Select name="tier" defaultValue={defaults?.tier ?? ""}>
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
              defaultValue={defaults?.website}
            />
          </FormField>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label={translations("riskOwner")} htmlFor="ownerId">
            {(controlProps) => (
              <Select
                name="ownerId"
                defaultValue={
                  defaults?.ownerId ? defaults.ownerId : UNASSIGNED_SELECT_VALUE
                }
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
                defaultValue={defaults?.dataSensitivity ?? ""}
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
                defaultValue={defaults?.contractValue ?? ""}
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
                defaultValue={defaults?.geographicRisk ?? ""}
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
              defaultValue={defaults?.tags ?? ""}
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
              defaultValue={defaults?.serviceDescription}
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
              defaultValue={defaults?.contractRenewalDate}
            />
          </FormField>
        </div>
        <Separator className="my-1" />
        <FormField label={translations("notes")} htmlFor="notes">
          <Textarea
            id="notes"
            name="notes"
            defaultValue={defaults?.notes}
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
      <div className="flex items-center gap-3">
        <Button type="submit" form="vendor-edit-form" disabled={isPending}>
          <Save aria-hidden="true" className="size-4" />
          {submitLabel}
        </Button>
        <Button asChild variant="outline">
          <Link href={resolvedCancelHref}>{translations("cancel")}</Link>
        </Button>
      </div>
    </>
  );
}
