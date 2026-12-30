"use client";

import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState } from "@/components/empty-state";
import { ScoreBadge } from "@/components/score-badge";
import { SectionCard } from "@/components/section-card";
import { summarizeAttention } from "@/lib/attention";
import { useActionSheet } from "@/hooks/use-action-sheet";
import { cn, type ScoreThresholds } from "@/lib/utils";

type OverdueEntry = {
  vendorId: string;
  vendorName: string;
  overdueCount: number;
  mostOverdueAssessmentId: string | null;
  mostOverdueDate: Date | null;
};

type BelowThresholdEntry = {
  vendorId: string;
  vendorName: string;
  score: number | null;
};

type ReassessmentEntry = {
  id: string;
  vendorId: string;
  vendorName: string;
  label: string;
  daysUntil: number;
  date: Date | string;
};

type UnreviewedAssessment = {
  id: string;
  title: string;
  vendorId: string;
  vendorName: string;
  submittedAt: Date | string | null;
};

type ClarificationAssessment = {
  id: string;
  title: string;
  vendorId: string;
  vendorName: string;
};

type FailedEmailEntry = {
  id: string;
  sentTo: string;
  subject: string;
  status: string;
  sentAt: Date | string;
};

type SheetGroup =
  | "unreviewed"
  | "overdue"
  | "belowThreshold"
  | "reassessments"
  | "clarifications"
  | "failedEmails";

type AttentionRow = {
  key: SheetGroup;
  title: string;
  description: string;
  count: number;
};

type PortfolioNeedsAttentionProps = {
  overdueGroups: OverdueEntry[];
  belowThresholdGroups: BelowThresholdEntry[];
  keyDates?: ReassessmentEntry[];
  unreviewedAssessments: UnreviewedAssessment[];
  clarificationAssessments: ClarificationAssessment[];
  failedEmails: FailedEmailEntry[];
  amberThreshold: number;
  thresholds: ScoreThresholds;
};

const ROW_CLASSES =
  "hover:bg-accent/40 focus-visible:bg-accent/40 focus-visible:ring-ring flex w-full items-center gap-3 p-3 text-start transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:outline-none";

export function PortfolioNeedsAttention({
  overdueGroups,
  belowThresholdGroups,
  keyDates,
  unreviewedAssessments,
  clarificationAssessments,
  failedEmails,
  amberThreshold,
  thresholds,
}: PortfolioNeedsAttentionProps) {
  const translations = useTranslations("Dashboard");
  const adminEmailTranslations = useTranslations("Admin.emailTracking");
  const dateFormatter = useFormatter();
  const {
    selected: activeSheet,
    open: sheetOpen,
    setOpen: setSheetOpen,
    openWith: openSheet,
    handleCloseAutoFocus,
  } = useActionSheet<SheetGroup>();
  const amberPercent = Math.round(amberThreshold * 100);
  const reassessments = keyDates ?? [];
  const totalOverdueAssessments = overdueGroups.reduce(
    (sum, entry) => sum + entry.overdueCount,
    0,
  );

  function formatDate(value: Date | string): string {
    return dateFormatter.dateTime(new Date(value), {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  }

  const rows: AttentionRow[] = [];
  if (unreviewedAssessments.length > 0) {
    rows.push({
      key: "unreviewed",
      title: translations("attention.triage.unreviewedTitle"),
      description: translations("attention.triage.unreviewedDescription"),
      count: unreviewedAssessments.length,
    });
  }
  if (totalOverdueAssessments > 0) {
    rows.push({
      key: "overdue",
      title: translations("attention.groups.overdue"),
      description: translations("attention.triage.overdueDescription"),
      count: totalOverdueAssessments,
    });
  }
  if (belowThresholdGroups.length > 0) {
    rows.push({
      key: "belowThreshold",
      title: translations("attention.groups.belowThreshold"),
      description: translations("attention.triage.belowThresholdDescription", {
        percent: amberPercent,
      }),
      count: belowThresholdGroups.length,
    });
  }
  if (reassessments.length > 0) {
    rows.push({
      key: "reassessments",
      title: translations("attention.groups.keyDates"),
      description: translations("attention.triage.reassessmentsDescription"),
      count: reassessments.length,
    });
  }
  if (clarificationAssessments.length > 0) {
    rows.push({
      key: "clarifications",
      title: translations("attention.triage.clarificationsTitle"),
      description: translations("attention.triage.clarificationsDescription"),
      count: clarificationAssessments.length,
    });
  }
  if (failedEmails.length > 0) {
    rows.push({
      key: "failedEmails",
      title: translations("attention.triage.failedEmailsTitle"),
      description: translations("attention.triage.failedEmailsDescription"),
      count: failedEmails.length,
    });
  }

  const attentionSummary = summarizeAttention({
    unreviewed: unreviewedAssessments.length,
    overdueAssessments: totalOverdueAssessments,
    belowThreshold: belowThresholdGroups.length,
    reassessments: reassessments.length,
    clarifications: clarificationAssessments.length,
    failedEmails: failedEmails.length,
  });
  const totalItems = attentionSummary.totalItems;
  if (totalItems === 0) {
    return (
      <SectionCard title={translations("attention.title")}>
        <EmptyState
          compact
          icon="findings"
          title={translations("attention.allClear")}
        />
      </SectionCard>
    );
  }

  let sheetTitle = "";
  let sheetDescription = "";
  let sheetCount = 0;
  let sheetHref = "";
  let sheetFooter = "";
  if (activeSheet === "unreviewed") {
    sheetTitle = translations("attention.triage.unreviewedTitle");
    sheetDescription = translations("attention.triage.unreviewedDescription");
    sheetCount = unreviewedAssessments.length;
    sheetHref = "/assessments?status=SUBMITTED";
    sheetFooter = translations("attention.triage.viewUnreviewed");
  } else if (activeSheet === "overdue") {
    sheetTitle = translations("attention.groups.overdue");
    sheetDescription = translations("attention.triage.overdueSheetDescription");
    sheetCount = totalOverdueAssessments;
    sheetHref = "/assessments?scope=overdue";
    sheetFooter = translations("attention.triage.viewOverdue");
  } else if (activeSheet === "belowThreshold") {
    sheetTitle = translations("attention.groups.belowThreshold");
    sheetDescription = translations(
      "attention.triage.belowThresholdSheetDescription",
      { percent: amberPercent },
    );
    sheetCount = belowThresholdGroups.length;
    sheetHref = "/vendors?sort=score-asc";
    sheetFooter = translations("attention.triage.viewBelowThreshold");
  } else if (activeSheet === "reassessments") {
    sheetTitle = translations("attention.groups.keyDates");
    sheetDescription = translations(
      "attention.triage.reassessmentsSheetDescription",
    );
    sheetCount = reassessments.length;
    sheetHref = "/assessments";
    sheetFooter = translations("attention.triage.viewReassessments");
  } else if (activeSheet === "clarifications") {
    sheetTitle = translations("attention.triage.clarificationsTitle");
    sheetDescription = translations(
      "attention.triage.clarificationsDescription",
    );
    sheetCount = clarificationAssessments.length;
    sheetHref = "/assessments";
    sheetFooter = translations("attention.triage.viewClarifications");
  } else if (activeSheet === "failedEmails") {
    sheetTitle = translations("attention.triage.failedEmailsTitle");
    sheetDescription = translations("attention.triage.failedEmailsDescription");
    sheetCount = failedEmails.length;
    sheetHref = "/admin/email-tracking";
    sheetFooter = adminEmailTranslations("title");
  }

  function renderSheetItems() {
    if (activeSheet === "unreviewed") {
      return unreviewedAssessments.map((entry) => (
        <Link
          key={entry.id}
          href={`/assessments/${entry.id}`}
          className={ROW_CLASSES}
        >
          <div className="min-w-0 flex-1">
            <p dir="auto" className="truncate text-sm font-medium">
              {entry.vendorName}
            </p>
            <p className="text-muted-foreground truncate text-xs">
              <span dir="auto">{entry.title}</span>
              {entry.submittedAt ? ` · ${formatDate(entry.submittedAt)}` : ""}
            </p>
          </div>
          <ChevronRight
            aria-hidden="true"
            className="text-muted-foreground size-4 shrink-0 rtl:rotate-180"
          />
        </Link>
      ));
    }

    if (activeSheet === "overdue") {
      return overdueGroups.map((entry) => {
        const href = entry.mostOverdueAssessmentId
          ? `/assessments/${entry.mostOverdueAssessmentId}`
          : `/vendors/${entry.vendorId}?tab=assessments`;
        return (
          <Link key={entry.vendorId} href={href} className={ROW_CLASSES}>
            <div className="min-w-0 flex-1">
              <p dir="auto" className="truncate text-sm font-medium">
                {entry.vendorName}
              </p>
              <p className="text-muted-foreground truncate text-xs">
                {translations("attention.overdueAssessment", {
                  count: entry.overdueCount,
                })}
                {entry.mostOverdueDate
                  ? ` · ${translations("attention.oldestSince", {
                      date: formatDate(entry.mostOverdueDate),
                    })}`
                  : ""}
              </p>
            </div>
            <ChevronRight
              aria-hidden="true"
              className="text-muted-foreground size-4 shrink-0 rtl:rotate-180"
            />
          </Link>
        );
      });
    }

    if (activeSheet === "belowThreshold") {
      return belowThresholdGroups.map((entry) => (
        <Link
          key={entry.vendorId}
          href={`/vendors/${entry.vendorId}`}
          className={ROW_CLASSES}
        >
          <div className="min-w-0 flex-1">
            <p dir="auto" className="truncate text-sm font-medium">
              {entry.vendorName}
            </p>
            <p className="text-muted-foreground text-xs">
              {translations("attention.belowThreshold", {
                percent: amberPercent,
              })}
            </p>
          </div>
          {entry.score !== null ? (
            <ScoreBadge score={entry.score} thresholds={thresholds} size="sm" />
          ) : null}
          <ChevronRight
            aria-hidden="true"
            className="text-muted-foreground size-4 shrink-0 rtl:rotate-180"
          />
        </Link>
      ));
    }

    if (activeSheet === "reassessments") {
      return reassessments.map((entry) => {
        const isOverdue = entry.daysUntil < 0;
        return (
          <Link
            key={entry.id}
            href={`/vendors/${entry.vendorId}`}
            className={ROW_CLASSES}
          >
            <div className="min-w-0 flex-1">
              <p dir="auto" className="truncate text-sm font-medium">
                {entry.vendorName}
              </p>
              <p className="text-muted-foreground truncate text-xs">
                <span dir="auto">{entry.label}</span> · {formatDate(entry.date)}
              </p>
            </div>
            <span
              className={cn(
                "shrink-0 text-xs font-medium",
                isOverdue ? "text-destructive-text" : "text-muted-foreground",
              )}
            >
              {isOverdue
                ? translations("attention.daysOverdue", {
                    days: Math.abs(entry.daysUntil),
                  })
                : translations("attention.inDays", { days: entry.daysUntil })}
            </span>
            <ChevronRight
              aria-hidden="true"
              className="text-muted-foreground size-4 shrink-0 rtl:rotate-180"
            />
          </Link>
        );
      });
    }

    if (activeSheet === "clarifications") {
      return clarificationAssessments.map((entry) => (
        <Link
          key={entry.id}
          href={`/assessments/${entry.id}`}
          className={ROW_CLASSES}
        >
          <div className="min-w-0 flex-1">
            <p dir="auto" className="truncate text-sm font-medium">
              {entry.vendorName}
            </p>
            <p className="text-muted-foreground truncate text-xs">
              <span dir="auto">{entry.title}</span>
            </p>
          </div>
          <ChevronRight
            aria-hidden="true"
            className="text-muted-foreground size-4 shrink-0 rtl:rotate-180"
          />
        </Link>
      ));
    }

    return failedEmails.map((entry) => (
      <Link
        key={entry.id}
        href={`/admin/email-tracking?status=${entry.status}&recipient=${encodeURIComponent(entry.sentTo)}`}
        className={ROW_CLASSES}
      >
        <div className="min-w-0 flex-1">
          <p dir="auto" className="truncate text-sm font-medium">
            {entry.sentTo}
          </p>
          <p className="text-muted-foreground truncate text-xs">
            <span dir="auto">{entry.subject}</span> · {formatDate(entry.sentAt)}
          </p>
        </div>
        <ChevronRight
          aria-hidden="true"
          className="text-muted-foreground size-4 shrink-0 rtl:rotate-180"
        />
      </Link>
    ));
  }

  return (
    <>
      <SectionCard
        title={translations("attention.title")}
        description={translations("attention.triage.summary", {
          count: totalItems,
          areas: attentionSummary.areas,
        })}
        flush
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="ps-6">
                {translations("attention.triage.columns.area")}
              </TableHead>
              <TableHead>
                {translations("attention.triage.columns.what")}
              </TableHead>
              <TableHead className="text-end">
                {translations("attention.triage.columns.count")}
              </TableHead>
              <TableHead className="w-10 pe-6">
                <span className="sr-only">
                  {translations("attention.triage.columns.open")}
                </span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow
                key={row.key}
                className="hover:bg-accent/40 focus-within:bg-accent/40 cursor-pointer transition-colors"
                onClick={(event) => {
                  const trigger = event.currentTarget.querySelector("button");
                  if (trigger) {
                    openSheet(row.key, trigger);
                  }
                }}
              >
                <TableCell className="ps-6 font-semibold whitespace-normal">
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    aria-label={`${row.title}: ${row.description} (${row.count})`}
                    onClick={(event) => {
                      event.stopPropagation();
                      openSheet(row.key, event.currentTarget);
                    }}
                    className="focus-visible:ring-ring text-start font-semibold focus-visible:rounded-sm focus-visible:ring-2 focus-visible:outline-none"
                  >
                    {row.title}
                  </button>
                </TableCell>
                <TableCell className="text-muted-foreground whitespace-normal">
                  {row.description}
                </TableCell>
                <TableCell className="text-end font-semibold tabular-nums">
                  {row.count}
                </TableCell>
                <TableCell className="w-10 pe-6 text-end">
                  <ChevronRight
                    aria-hidden="true"
                    className="text-muted-foreground inline size-4 rtl:rotate-180"
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </SectionCard>

      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        {activeSheet ? (
          <SheetContent
            className="w-full overflow-y-auto sm:max-w-md"
            onCloseAutoFocus={handleCloseAutoFocus}
          >
            <SheetHeader>
              <SheetTitle>
                {sheetTitle} ({sheetCount})
              </SheetTitle>
              <SheetDescription>{sheetDescription}</SheetDescription>
            </SheetHeader>
            <div className="flex flex-1 flex-col px-4 pb-4">
              <div className="flex flex-col divide-y overflow-hidden rounded-lg border">
                {renderSheetItems()}
              </div>
            </div>
            <SheetFooter className="px-4">
              <Button asChild variant="outline" size="sm" className="w-full">
                <Link href={sheetHref}>{sheetFooter}</Link>
              </Button>
            </SheetFooter>
          </SheetContent>
        ) : null}
      </Sheet>
    </>
  );
}
