"use client";

import { useState, useActionState } from "react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { Check } from "lucide-react";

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
import { AUTOMATED_FINDING_DESCRIPTION } from "@/lib/schemas/findings";
import { bulkUpdateFindingStatusesAction } from "@/lib/actions/findings";
import type { RegisterFinding } from "@/lib/db/findings";
import { cn } from "@/lib/utils";

type BulkFindingsWrapperProps = {
  findings: RegisterFinding[];
  canReview: boolean;
  canViewVendors: boolean;
  backParam?: string;
};

export function BulkFindingsWrapper({
  findings,
  canReview,
  canViewVendors,
  backParam = "",
}: BulkFindingsWrapperProps) {
  const translations = useTranslations("RiskRegister.bulk");
  const registerTranslations = useTranslations("RiskRegister");
  const findingTranslations = useTranslations("Assessments.detail.findings");
  const commonTranslations = useTranslations("Common");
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
      timeZone: "UTC",
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {canReview && selectedCount > 0 ? (
        <div className="bg-foreground text-background sticky top-[var(--app-header-height)] z-10 flex flex-wrap items-center justify-between gap-3 rounded-lg px-3 py-2.5 shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span
              aria-hidden="true"
              className="bg-background text-foreground grid size-4 shrink-0 place-items-center rounded-sm"
            >
              <Check aria-hidden="true" className="size-3" strokeWidth={3} />
            </span>
            <span className="text-sm font-medium">
              {translations("selectedOnPage", { count: selectedCount })}
            </span>
            <span aria-hidden="true" className="text-background/40">
              ·
            </span>
            <Select value={targetStatus} onValueChange={setTargetStatus}>
              <SelectTrigger
                className="border-background/25 bg-background/10 text-background hover:bg-background/15 [&_svg:not([class*='text-'])]:text-background/70 h-8 w-52 text-xs [&_[data-slot=select-value]]:block [&_[data-slot=select-value]]:min-w-0 [&_[data-slot=select-value]]:truncate"
                aria-label={translations("setStatus")}
              >
                <span className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
                  <span className="text-background/70 shrink-0">
                    {translations("setStatus")}:
                  </span>
                  <SelectValue />
                </span>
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
                <Button
                  type="button"
                  size="sm"
                  disabled={isPending}
                  className="bg-background text-foreground hover:bg-background/90"
                >
                  {isPending
                    ? translations("applying")
                    : translations("applySelected", { count: selectedCount })}
                </Button>
              </ConfirmDialog>
            </form>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-background hover:bg-background/10 hover:text-background"
            onClick={() => setSelected(new Set())}
            disabled={isPending}
          >
            {translations("clearSelection")}
          </Button>
        </div>
      ) : null}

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

      {findings.map((finding) => {
        const isSelected = selected.has(finding.id);
        const isOpen = finding.status === "OPEN";
        const weightLabel = commonTranslations.has(`tiers.${finding.severity}`)
          ? commonTranslations(`tiers.${finding.severity}`)
          : finding.severity;
        const description =
          finding.description === AUTOMATED_FINDING_DESCRIPTION
            ? translations("automatedDescription")
            : finding.description;
        return (
          <section
            key={finding.id}
            className={cn(
              "bg-card rounded-xl border p-4 shadow-sm transition-colors",
              isSelected
                ? "border-primary/40 ring-primary/10 ring-2"
                : "border-border/60",
            )}
          >
            <div className="flex items-start gap-3">
              {canReview ? (
                <Checkbox
                  checked={isSelected}
                  aria-label={finding.title}
                  onCheckedChange={() => toggleSelection(finding.id)}
                  className="mt-1"
                />
              ) : null}
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h2 dir="auto" className="min-w-0 text-sm font-semibold">
                    {finding.title}
                  </h2>
                  <FindingBadges
                    severity={finding.severity}
                    status={finding.status}
                  />
                </div>

                <div className="text-muted-foreground flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs">
                  {canViewVendors ? (
                    <Link
                      href={`/vendors/${finding.vendorId}${backParam}`}
                      className="text-primary-text font-medium hover:underline"
                    >
                      {finding.vendorName}
                    </Link>
                  ) : (
                    <span dir="auto" className="font-medium">
                      {finding.vendorName}
                    </span>
                  )}
                  <span aria-hidden="true">·</span>
                  <Link
                    href={`/assessments/${finding.assessmentId}`}
                    className="text-primary-text hover:underline"
                  >
                    {finding.assessmentTitle}
                  </Link>
                  {finding.controlCodes.length > 0 ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <ControlCodePills codes={finding.controlCodes} />
                    </>
                  ) : null}
                  <span aria-hidden="true">·</span>
                  {isOpen ? (
                    <>
                      <span>
                        {registerTranslations("card.opened", {
                          date: formatDate(finding.createdAt),
                        })}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {registerTranslations("card.openDays", {
                          days: finding.openDays,
                        })}
                      </span>
                    </>
                  ) : finding.resolvedAt ? (
                    <span>
                      {registerTranslations("card.resolvedBy", {
                        date: formatDate(finding.resolvedAt),
                        name:
                          finding.resolvedByName ??
                          findingTranslations("deletedUser"),
                      })}
                    </span>
                  ) : (
                    <span>
                      {registerTranslations("card.opened", {
                        date: formatDate(finding.createdAt),
                      })}
                    </span>
                  )}
                </div>

                <p className="text-muted-foreground text-xs leading-relaxed">
                  {description}
                </p>

                {isOpen && finding.severity === "CRITICAL" ? (
                  <div className="bg-muted/30 border-border/60 text-muted-foreground rounded-lg border px-3 py-2 text-xs">
                    {registerTranslations("card.suggestedNextStep")}
                  </div>
                ) : null}

                {finding.resolutionNote ? (
                  <p className="bg-muted/30 border-border/60 text-muted-foreground rounded-lg border px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap">
                    <span className="text-foreground font-medium">
                      {finding.status === "RISK_ACCEPTED"
                        ? registerTranslations("card.riskAcceptanceNote")
                        : registerTranslations("card.resolutionNote")}
                    </span>{" "}
                    {finding.resolutionNote}
                  </p>
                ) : null}

                {isOpen || canReview ? (
                  <div className="mt-0.5 flex flex-wrap items-center justify-between gap-2">
                    {isOpen ? (
                      <span className="text-muted-foreground text-xs">
                        {finding.expectedAnswer
                          ? registerTranslations(
                              "card.assessmentAnswerExpected",
                              {
                                weight: weightLabel,
                                answer: finding.expectedAnswer,
                              },
                            )
                          : registerTranslations("card.assessmentAnswer", {
                              weight: weightLabel,
                            })}
                      </span>
                    ) : (
                      <span />
                    )}
                    {canReview ? (
                      <FindingStatusSheet
                        findingId={finding.id}
                        title={finding.title}
                        vendorName={finding.vendorName}
                        assessmentTitle={finding.assessmentTitle}
                        currentStatus={finding.status}
                        currentNote={finding.resolutionNote ?? ""}
                        severity={finding.severity}
                      />
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}
