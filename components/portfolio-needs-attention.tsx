"use client";

import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import {
  AlertTriangle,
  CalendarClock,
  ChevronRight,
  ClipboardCheck,
  Mail,
  MessageSquare,
  TrendingDown,
  type LucideIcon,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { ScoreBadge } from "@/components/score-badge";
import { summarizeAttention } from "@/lib/attention";
import { type ScoreThresholds } from "@/lib/utils";
import { SectionCard } from "@/components/section-card";
import { useActionSheet } from "@/hooks/use-action-sheet";
import { cn } from "@/lib/utils";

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

type SheetGroup = "overdue" | "belowThreshold" | "reassessments";
type AttentionTone = "danger" | "warning" | "info";

type AttentionRow = {
  key: string;
  title: string;
  description: string;
  count: number;
  tone: AttentionTone;
  icon: LucideIcon;
  href?: string;
  sheet?: SheetGroup;
};

type PortfolioNeedsAttentionProps = {
  overdueGroups: OverdueEntry[];
  belowThresholdGroups: BelowThresholdEntry[];
  keyDates?: ReassessmentEntry[];
  amberThreshold: number;
  unreviewedCount: number;
  clarificationCount: number;
  failedEmailCount: number;
  thresholds: ScoreThresholds;
};

const TONE_CLASSES: Record<AttentionTone, { icon: string; badge: string }> = {
  danger: {
    icon: "bg-destructive/10 text-destructive-text",
    badge: "border-transparent bg-destructive/10 text-destructive-text",
  },
  warning: {
    icon: "bg-warning/10 text-warning-text",
    badge: "border-transparent bg-warning/10 text-warning-text",
  },
  info: {
    icon: "bg-info/10 text-info-text",
    badge: "border-transparent bg-info/10 text-info-text",
  },
};

const ROW_CLASSES =
  "hover:bg-accent/40 focus-visible:bg-accent/40 focus-visible:ring-ring flex w-full items-center gap-3 p-3 text-start transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:outline-none";

export function PortfolioNeedsAttention({
  overdueGroups,
  belowThresholdGroups,
  keyDates,
  amberThreshold,
  unreviewedCount,
  clarificationCount,
  failedEmailCount,
  thresholds,
}: PortfolioNeedsAttentionProps) {
  const translations = useTranslations("Dashboard");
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

  const rows: AttentionRow[] = [];
  if (unreviewedCount > 0) {
    rows.push({
      key: "unreviewed",
      title: translations("attention.triage.unreviewedTitle"),
      description: translations("attention.triage.unreviewedDescription"),
      count: unreviewedCount,
      tone: "info",
      icon: ClipboardCheck,
      href: "/assessments?status=SUBMITTED",
    });
  }
  if (totalOverdueAssessments > 0) {
    rows.push({
      key: "overdue",
      title: translations("attention.groups.overdue"),
      description: translations("attention.triage.overdueDescription"),
      count: totalOverdueAssessments,
      tone: "danger",
      icon: AlertTriangle,
      sheet: "overdue",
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
      tone: "danger",
      icon: TrendingDown,
      sheet: "belowThreshold",
    });
  }
  if (reassessments.length > 0) {
    rows.push({
      key: "reassessments",
      title: translations("attention.groups.keyDates"),
      description: translations("attention.triage.reassessmentsDescription"),
      count: reassessments.length,
      tone: "warning",
      icon: CalendarClock,
      sheet: "reassessments",
    });
  }
  if (clarificationCount > 0) {
    rows.push({
      key: "clarifications",
      title: translations("attention.triage.clarificationsTitle"),
      description: translations("attention.triage.clarificationsDescription"),
      count: clarificationCount,
      tone: "warning",
      icon: MessageSquare,
      href: "/assessments",
    });
  }
  if (failedEmailCount > 0) {
    rows.push({
      key: "failedEmails",
      title: translations("attention.triage.failedEmailsTitle"),
      description: translations("attention.triage.failedEmailsDescription"),
      count: failedEmailCount,
      tone: "warning",
      icon: Mail,
      href: "/admin/email-tracking?status=FAILED",
    });
  }

  const attentionSummary = summarizeAttention({
    unreviewed: unreviewedCount,
    overdueAssessments: totalOverdueAssessments,
    belowThreshold: belowThresholdGroups.length,
    reassessments: reassessments.length,
    clarifications: clarificationCount,
    failedEmails: failedEmailCount,
  });
  const totalItems = attentionSummary.totalItems;
  if (totalItems === 0) {
    return (
      <SectionCard title={translations("attention.title")}>
        <p className="text-muted-foreground text-sm">
          {translations("attention.allClear")}
        </p>
      </SectionCard>
    );
  }

  let sheetTitle = "";
  let sheetDescription = "";
  let sheetCount = 0;
  let sheetHref = "";
  let sheetFooter = "";
  if (activeSheet === "overdue") {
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
  }

  function renderSheetItems() {
    if (activeSheet === "overdue") {
      return overdueGroups.map((entry) => {
        const href = entry.mostOverdueAssessmentId
          ? `/assessments/${entry.mostOverdueAssessmentId}`
          : `/vendors/${entry.vendorId}?tab=assessments`;
        return (
          <Link key={entry.vendorId} href={href} className={ROW_CLASSES}>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{entry.vendorName}</p>
              <p className="text-muted-foreground truncate text-xs">
                {translations("attention.overdueAssessment", {
                  count: entry.overdueCount,
                })}
                {entry.mostOverdueDate
                  ? ` · ${translations("attention.oldestSince", {
                      date: dateFormatter.dateTime(entry.mostOverdueDate, {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                        timeZone: "UTC",
                      }),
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
            <p className="truncate text-sm font-medium">{entry.vendorName}</p>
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

    return reassessments.map((entry) => {
      const isOverdue = entry.daysUntil < 0;
      return (
        <Link
          key={entry.id}
          href={`/vendors/${entry.vendorId}`}
          className={ROW_CLASSES}
        >
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{entry.vendorName}</p>
            <p className="text-muted-foreground truncate text-xs">
              {entry.label} ·{" "}
              {dateFormatter.dateTime(new Date(entry.date), {
                day: "2-digit",
                month: "short",
                year: "numeric",
                timeZone: "UTC",
              })}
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

  return (
    <>
      <SectionCard
        title={translations("attention.title")}
        description={translations("attention.triage.summary", {
          count: totalItems,
          areas: attentionSummary.areas,
        })}
      >
        <div className="flex flex-col divide-y overflow-hidden rounded-lg border">
          {rows.map((row) => {
            const Icon = row.icon;
            const content = (
              <>
                <span
                  className={cn(
                    "grid size-8 shrink-0 place-items-center rounded-lg",
                    TONE_CLASSES[row.tone].icon,
                  )}
                >
                  <Icon aria-hidden="true" className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{row.title}</span>
                  <span className="text-muted-foreground block text-xs">
                    {row.description}
                  </span>
                </span>
                <Badge
                  variant="secondary"
                  className={cn(
                    "shrink-0 text-xs tabular-nums",
                    TONE_CLASSES[row.tone].badge,
                  )}
                >
                  {row.count}
                </Badge>
                <ChevronRight
                  aria-hidden="true"
                  className="text-muted-foreground size-4 shrink-0 rtl:rotate-180"
                />
              </>
            );
            if (row.href) {
              return (
                <Link key={row.key} href={row.href} className={ROW_CLASSES}>
                  {content}
                </Link>
              );
            }
            return (
              <button
                key={row.key}
                type="button"
                aria-haspopup="dialog"
                onClick={(event) => {
                  if (row.sheet) {
                    openSheet(row.sheet, event.currentTarget);
                  }
                }}
                className={ROW_CLASSES}
              >
                {content}
              </button>
            );
          })}
        </div>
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
