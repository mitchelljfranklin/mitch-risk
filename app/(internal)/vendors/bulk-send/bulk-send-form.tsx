"use client";

import { useActionState, useState, startTransition } from "react";
import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Stepper,
  StepperContent,
  StepperIndicator,
  StepperItem,
  StepperLabel,
  StepperList,
  StepperNext,
  StepperPrevious,
  StepperSeparator,
  StepperTrigger,
} from "@/components/ui/stepper";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { sendBulkAssessmentsAction } from "@/lib/actions/assessments";
import { isPasswordWithinMaxBytes } from "@/lib/password-limits";
import { UNASSIGNED_SELECT_VALUE } from "@/lib/select-values";
import { VendorTierBadge } from "@/components/vendor-tier-badge";

type VendorOption = {
  id: string;
  name: string;
  contactEmail: string;
  tier: string | null;
};

type BulkSendFormProps = {
  vendors: VendorOption[];
  templates: { id: string; label: string }[];
  reviewers: { id: string; label: string }[];
  defaultDueDate?: string;
};

type BulkSendState =
  | {
      ok: boolean;
      message: string;
      sent?: number;
      skipped?: number;
      emailFailed?: number;
      sentVendorIds?: string[];
    }
  | undefined;

export function BulkSendForm({
  vendors,
  templates,
  reviewers,
  defaultDueDate,
}: BulkSendFormProps) {
  const translations = useTranslations("BulkSend");
  const errorTranslations = useTranslations("Assessments.errors");
  const commonTranslations = useTranslations("Common");
  const tierTranslations = useTranslations("Common.tiers");
  const [state, formAction, isPending] = useActionState(
    sendBulkAssessmentsAction,
    undefined as BulkSendState,
  );

  const [templateId, setTemplateId] = useState("");
  const [dueDate, setDueDate] = useState(defaultDueDate ?? "");
  const [reviewerId, setReviewerId] = useState("");
  const [portalPassword, setPortalPassword] = useState("");
  const passwordTooLong =
    portalPassword.length > 0 && !isPasswordWithinMaxBytes(portalPassword);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  useActionFeedback(
    state as { ok?: boolean; message?: string } | undefined,
    (successState) => {
      const sentVendorIds = new Set(
        (successState as BulkSendState)?.sentVendorIds ?? [],
      );
      if (sentVendorIds.size === 0) {
        return;
      }
      setPortalPassword("");
      setSelectedIds(
        (previous) =>
          new Set(
            [...previous].filter((vendorId) => !sentVendorIds.has(vendorId)),
          ),
      );
    },
  );

  const filtered = vendors.filter((vendor) =>
    vendor.name.toLowerCase().includes(search.toLowerCase()),
  );
  const selectedVendors = vendors.filter((vendor) =>
    selectedIds.has(vendor.id),
  );

  const allSelected =
    filtered.length > 0 &&
    filtered.every((vendor) => selectedIds.has(vendor.id));

  function toggleAll(checked: boolean) {
    if (checked) {
      setSelectedIds(new Set(filtered.map((vendor) => vendor.id)));
    } else {
      setSelectedIds(new Set());
    }
  }

  function handleSend() {
    const formData = new FormData();
    formData.set("templateId", templateId);
    formData.set("dueDate", dueDate);
    formData.set("reviewerId", reviewerId);
    if (portalPassword) formData.set("portalPassword", portalPassword);
    for (const id of selectedIds) {
      formData.append("vendorIds", id);
    }
    startTransition(() => {
      formAction(formData);
    });
  }

  const templateLabel =
    templates.find((template) => template.id === templateId)?.label ?? "";
  const summaryParts: string[] = [];
  if (dueDate) {
    summaryParts.push(translations("due", { date: dueDate }));
  }
  if (reviewerId) {
    summaryParts.push(
      translations("reviewerLabel", {
        name:
          reviewers.find((reviewer) => reviewer.id === reviewerId)?.label ??
          reviewerId,
      }),
    );
  }
  if (portalPassword) {
    summaryParts.push(translations("portalPasswordSet"));
  }

  return (
    <Stepper defaultValue="configure" className="flex flex-col gap-6">
      <StepperList
        aria-label={commonTranslations("progressSteps")}
        className="mx-auto flex w-fit items-center gap-2"
      >
        <StepperItem value="configure" defaultTrigger={false}>
          <StepperTrigger className="flex flex-col items-center gap-1">
            <StepperIndicator className="flex size-8 items-center justify-center rounded-full border-2 text-sm font-medium" />
            <StepperLabel className="text-xs font-medium">
              {translations("steps.configure")}
            </StepperLabel>
          </StepperTrigger>
          <StepperSeparator className="bg-muted-foreground/20 mx-2 h-0.5 w-12" />
        </StepperItem>
        <StepperItem value="select" defaultTrigger={false}>
          <StepperTrigger className="flex flex-col items-center gap-1">
            <StepperIndicator className="flex size-8 items-center justify-center rounded-full border-2 text-sm font-medium" />
            <StepperLabel className="text-xs font-medium">
              {translations("steps.vendors")}
            </StepperLabel>
          </StepperTrigger>
          <StepperSeparator className="bg-muted-foreground/20 mx-2 h-0.5 w-12" />
        </StepperItem>
        <StepperItem value="review" defaultTrigger={false}>
          <StepperTrigger className="flex flex-col items-center gap-1">
            <StepperIndicator className="flex size-8 items-center justify-center rounded-full border-2 text-sm font-medium" />
            <StepperLabel className="text-xs font-medium">
              {translations("steps.send")}
            </StepperLabel>
          </StepperTrigger>
        </StepperItem>
      </StepperList>

      <StepperContent value="configure" className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <FormField label={translations("template")} htmlFor="templateId">
            {(controlProps) => (
              <Select value={templateId} onValueChange={setTemplateId} required>
                <SelectTrigger id={controlProps.id}>
                  <SelectValue placeholder={translations("selectTemplate")} />
                </SelectTrigger>
                <SelectContent>
                  {templates.map((template) => (
                    <SelectItem key={template.id} value={template.id}>
                      {template.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </FormField>
          <FormField label={translations("dueDate")} htmlFor="dueDate">
            <Input
              id="dueDate"
              type="date"
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
            />
          </FormField>
          <FormField label={translations("reviewer")} htmlFor="reviewerId">
            {(controlProps) => (
              <Select
                value={reviewerId || UNASSIGNED_SELECT_VALUE}
                onValueChange={(value) =>
                  setReviewerId(value === UNASSIGNED_SELECT_VALUE ? "" : value)
                }
              >
                <SelectTrigger id={controlProps.id}>
                  <SelectValue placeholder={translations("unassigned")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={UNASSIGNED_SELECT_VALUE}>
                    {translations("unassigned")}
                  </SelectItem>
                  {reviewers.map((reviewer) => (
                    <SelectItem key={reviewer.id} value={reviewer.id}>
                      {reviewer.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </FormField>
        </div>

        <FormField
          label={translations("portalPassword")}
          htmlFor="portalPassword"
          error={
            passwordTooLong ? errorTranslations("passwordTooLong") : undefined
          }
        >
          <Input
            id="portalPassword"
            value={portalPassword}
            onChange={(event) => setPortalPassword(event.target.value)}
            placeholder={translations("portalPasswordPlaceholder")}
            className="w-72 max-w-full"
          />
        </FormField>

        <StepperNext asChild>
          <Button
            size="sm"
            className="w-fit"
            disabled={!templateId || passwordTooLong}
          >
            {translations("next")}
          </Button>
        </StepperNext>
      </StepperContent>

      <StepperContent value="select" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            placeholder={translations("filterPlaceholder")}
            aria-label={translations("filterPlaceholder")}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="w-64"
          />
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={allSelected}
              onCheckedChange={(c) => toggleAll(c === true)}
            />
            {translations("selectAll")}
          </label>
          <span className="text-muted-foreground text-xs">
            {translations("selectedCount", { count: selectedIds.size })}
          </span>
        </div>

        {filtered.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            {translations("noMatch")}
          </p>
        ) : (
          <div className="max-h-96 overflow-y-auto rounded-lg border">
            {filtered.map((vendor) => (
              <label
                key={vendor.id}
                className="hover:bg-accent/40 flex cursor-pointer items-center gap-3 border-b p-3"
              >
                <Checkbox
                  checked={selectedIds.has(vendor.id)}
                  onCheckedChange={(checked) => {
                    setSelectedIds((prev) => {
                      const next = new Set(prev);
                      if (checked) next.add(vendor.id);
                      else next.delete(vendor.id);
                      return next;
                    });
                  }}
                />
                <div className="flex flex-1 items-center justify-between gap-2">
                  <div className="flex flex-col">
                    <span className="text-sm font-medium">{vendor.name}</span>
                    <span className="text-muted-foreground text-xs">
                      {vendor.contactEmail || translations("noEmail")}
                    </span>
                  </div>
                  {vendor.tier ? (
                    <VendorTierBadge
                      tier={vendor.tier}
                      label={
                        tierTranslations.has(vendor.tier)
                          ? tierTranslations(vendor.tier)
                          : vendor.tier
                      }
                    />
                  ) : null}
                </div>
              </label>
            ))}
          </div>
        )}

        <div className="flex items-center gap-3">
          <StepperPrevious asChild>
            <Button variant="outline" size="sm">
              {translations("back")}
            </Button>
          </StepperPrevious>
          <StepperNext asChild>
            <Button size="sm" disabled={selectedIds.size === 0}>
              {translations("next")}
            </Button>
          </StepperNext>
        </div>
      </StepperContent>

      <StepperContent value="review" className="flex flex-col gap-4">
        <div className="rounded-md border p-4">
          <p className="text-sm">
            {translations("sendingTo", {
              template: templateLabel || templateId,
              count: selectedVendors.length,
            })}
          </p>
          {summaryParts.length > 0 ? (
            <p className="text-muted-foreground mt-1 text-xs">
              {summaryParts.join(" · ")}
            </p>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-1">
            {selectedVendors.map((vendor) => (
              <Badge
                key={vendor.id}
                variant="secondary"
                className="text-xs"
                title={vendor.contactEmail}
              >
                {vendor.name}
              </Badge>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <StepperPrevious asChild>
            <Button variant="outline" size="sm">
              {translations("back")}
            </Button>
          </StepperPrevious>
          <Button
            size="sm"
            disabled={
              isPending ||
              selectedIds.size === 0 ||
              !templateId ||
              passwordTooLong
            }
            onClick={handleSend}
          >
            {isPending
              ? translations("sending")
              : translations("sendTo", { count: selectedIds.size })}
          </Button>
        </div>

        {state?.message ? (
          <p
            className={`text-sm ${state.ok ? "text-success-text" : "text-destructive"}`}
            role="alert"
          >
            {state.message}
          </p>
        ) : null}
      </StepperContent>
    </Stepper>
  );
}
