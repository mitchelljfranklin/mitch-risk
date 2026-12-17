"use client";

import { useState, useActionState } from "react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { ControlCodePills } from "@/components/control-code-pills";
import { FindingBadges } from "@/components/finding-badges";
import { FindingStatusSheet } from "@/components/finding-status-sheet";
import { SEVERITY_ACCENT } from "@/lib/schemas/assessment";
import { AUTOMATED_FINDING_DESCRIPTION } from "@/lib/schemas/findings";
import { bulkUpdateFindingStatusesAction } from "@/lib/actions/findings";
import type { RegisterFinding } from "@/lib/db/findings";
import { cn } from "@/lib/utils";

type BulkFindingsWrapperProps = {
  findings: RegisterFinding[];
  canReview: boolean;
  backParam?: string;
};

export function BulkFindingsWrapper({
  findings,
  canReview,
  backParam = "",
}: BulkFindingsWrapperProps) {
  const translations = useTranslations("RiskRegister.bulk");
  const registerTranslations = useTranslations("RiskRegister");
  const findingTranslations = useTranslations("Assessments.detail.findings");
  const dateFormatter = useFormatter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [targetStatus, setTargetStatus] = useState("REMEDIATED");
  const [state, bulkAction, isPending] = useActionState(
    bulkUpdateFindingStatusesAction,
    undefined,
  );
  useActionFeedback(state, () => setSelected(new Set()));

  const visibleSelected = findings.filter((finding) =>
    selected.has(finding.id),
  );
  const selectedCount = visibleSelected.length;
  const allSelected = findings.length > 0 && selectedCount === findings.length;
  const someSelected = selectedCount > 0 && !allSelected;

  function toggleSelection(findingId: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(findingId)) {
        next.delete(findingId);
      } else {
        next.add(findingId);
      }
      return next;
    });
  }

  function toggleSelectAll() {
    if (allSelected) {
      setSelected(new Set());
      return;
    }
    setSelected(new Set(findings.map((finding) => finding.id)));
  }

  function statusLabel(status: string): string {
    if (status === "REMEDIATED") {
      return translations("statusRemediated");
    }
    if (status === "RISK_ACCEPTED") {
      return translations("statusRiskAccepted");
    }
    if (status === "OPEN") {
      return translations("statusReopen");
    }
    return status;
  }

  function formatDate(date: Date): string {
    return dateFormatter.dateTime(date, {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {canReview && findings.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Checkbox
              id="select-all-findings"
              checked={
                allSelected ? true : someSelected ? "indeterminate" : false
              }
              aria-label={translations("selectAll")}
              onCheckedChange={toggleSelectAll}
            />
            <Label
              htmlFor="select-all-findings"
              className="cursor-pointer text-sm font-medium"
            >
              {translations("selectAll")}
            </Label>
            {selectedCount > 0 ? (
              <span className="text-muted-foreground text-xs tabular-nums">
                · {translations("selected", { count: selectedCount })}
              </span>
            ) : null}
          </div>
          <span className="text-muted-foreground text-xs">
            {translations("selectAllHint")}
          </span>
        </div>
      ) : null}

      {canReview && selectedCount > 0 ? (
        <div className="bg-accent/40 sticky top-14 z-10 flex flex-wrap items-center gap-3 rounded-lg border p-3">
          <span className="text-sm font-medium">
            {translations("selected", { count: selectedCount })}
          </span>
          <Select value={targetStatus} onValueChange={setTargetStatus}>
            <SelectTrigger
              className="w-44 text-xs"
              aria-label={translations("setStatus")}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="REMEDIATED">
                {translations("statusRemediated")}
              </SelectItem>
              <SelectItem value="RISK_ACCEPTED">
                {translations("statusRiskAccepted")}
              </SelectItem>
              <SelectItem value="OPEN">
                {translations("statusReopen")}
              </SelectItem>
            </SelectContent>
          </Select>
          <form
            id="bulk-findings-form"
            action={bulkAction}
            className="flex flex-wrap items-center gap-2"
          >
            <input
              type="hidden"
              name="findingIds"
              value={JSON.stringify(
                visibleSelected.map((finding) => finding.id),
              )}
            />
            <input type="hidden" name="status" value={targetStatus} />
            <ConfirmDialog
              title={translations("updateTitle", { count: selectedCount })}
              description={translations("updateDescription", {
                count: selectedCount,
                status: statusLabel(targetStatus),
              })}
              confirmLabel={translations("apply")}
              formId="bulk-findings-form"
            >
              <Button type="button" size="sm" disabled={isPending}>
                {isPending
                  ? translations("applying")
                  : translations("applySelected", { count: selectedCount })}
              </Button>
            </ConfirmDialog>
          </form>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setSelected(new Set())}
            disabled={isPending}
          >
            {translations("clearSelection")}
          </Button>
        </div>
      ) : null}

      {findings.map((finding) => (
        <section
          key={finding.id}
          className={cn(
            "border-border/60 bg-card rounded-xl border p-4 shadow-sm",
            SEVERITY_ACCENT[finding.severity] ?? "",
          )}
        >
          <div className="flex items-start gap-3">
            {canReview ? (
              <Checkbox
                checked={selected.has(finding.id)}
                aria-label={finding.title}
                onCheckedChange={() => toggleSelection(finding.id)}
                className="mt-1"
              />
            ) : null}
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h2 className="min-w-0 text-base font-semibold">
                  {finding.title}
                </h2>
                <FindingBadges
                  severity={finding.severity}
                  status={finding.status}
                />
              </div>
              <p className="text-muted-foreground text-xs">
                <Link
                  href={`/vendors/${finding.vendorId}${backParam}`}
                  className="hover:text-foreground font-medium hover:underline"
                >
                  {finding.vendorName}
                </Link>
                {" · "}
                <Link
                  href={`/assessments/${finding.assessmentId}`}
                  className="hover:text-foreground hover:underline"
                >
                  {finding.assessmentTitle}
                </Link>
                {" · "}
                {registerTranslations("card.opened", {
                  date: formatDate(finding.createdAt),
                })}
              </p>
              <p className="text-muted-foreground text-sm">
                {finding.description === AUTOMATED_FINDING_DESCRIPTION
                  ? translations("automatedDescription")
                  : finding.description}
              </p>
              {finding.controlCodes.length > 0 ? (
                <ControlCodePills codes={finding.controlCodes} />
              ) : null}
              {finding.resolutionNote ? (
                <p className="text-muted-foreground text-xs">
                  <span className="text-foreground font-medium">
                    {finding.status === "RISK_ACCEPTED"
                      ? registerTranslations("card.riskAcceptanceNote")
                      : registerTranslations("card.resolutionNote")}
                  </span>{" "}
                  {finding.resolutionNote}
                </p>
              ) : null}
              {finding.resolvedAt ? (
                <p className="text-muted-foreground text-xs">
                  {registerTranslations("card.resolvedBy", {
                    date: formatDate(finding.resolvedAt),
                    name:
                      finding.resolvedByName ??
                      findingTranslations("deletedUser"),
                  })}
                </p>
              ) : null}
              {canReview ? (
                <div className="mt-1 flex flex-wrap items-center justify-end gap-2">
                  <FindingStatusSheet
                    findingId={finding.id}
                    title={finding.title}
                    vendorName={finding.vendorName}
                    assessmentTitle={finding.assessmentTitle}
                    currentStatus={finding.status}
                    currentNote={finding.resolutionNote ?? ""}
                  />
                </div>
              ) : null}
            </div>
          </div>
        </section>
      ))}
    </div>
  );
}
