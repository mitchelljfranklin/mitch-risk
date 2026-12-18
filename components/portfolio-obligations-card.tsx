"use client";

import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { EmptyState } from "@/components/empty-state";
import { SectionCard } from "@/components/section-card";
import { useActionSheet } from "@/hooks/use-action-sheet";
import { type UpcomingKeyDate } from "@/lib/db/dashboard";
import { cn } from "@/lib/utils";

const PREVIEW_LIMIT = 3;

type PortfolioObligationsCardProps = {
  items: UpcomingKeyDate[];
};

export function PortfolioObligationsCard({
  items,
}: PortfolioObligationsCardProps) {
  const translations = useTranslations(
    "PortfolioOverview.certificatesContracts",
  );
  const formatter = useFormatter();
  const {
    selected: sheetSelected,
    open: sheetOpen,
    setOpen: setSheetOpen,
    openWith,
    handleCloseAutoFocus,
  } = useActionSheet<true>();
  const previewItems = items.slice(0, PREVIEW_LIMIT);
  const hasMore = items.length > PREVIEW_LIMIT;

  function renderItem(item: UpcomingKeyDate, inSheet: boolean) {
    const dateLabel = formatter.dateTime(item.date, {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
    const title =
      item.type === "Contract" ? translations("contract") : item.label;
    const relativeLabel =
      item.daysUntil < 0
        ? translations("daysOverdue", {
            count: Math.abs(item.daysUntil),
          })
        : item.daysUntil === 0
          ? translations("today")
          : translations("inDays", { count: item.daysUntil });
    const relativeClass =
      item.daysUntil < 0
        ? "bg-destructive/10 text-destructive-text"
        : item.daysUntil === 0
          ? "bg-warning/10 text-warning-text"
          : "bg-muted text-muted-foreground";
    return (
      <Link
        key={`${item.type}-${item.id}`}
        href={`/vendors/${item.vendorId}`}
        className={cn(
          "hover:bg-accent/40 flex items-center justify-between gap-3 transition-colors",
          inSheet ? "p-3" : "py-3 first:pt-0 last:pb-0",
        )}
      >
        <div className="min-w-0 flex-1">
          <p dir="auto" className="truncate text-sm font-medium">
            {title}
          </p>
          <p className="text-muted-foreground truncate text-xs">
            <span dir="auto">{item.vendorName}</span> · {dateLabel}
          </p>
        </div>
        <span
          className={cn(
            "shrink-0 rounded-full px-2 py-0.5 text-xs font-medium",
            relativeClass,
          )}
        >
          {relativeLabel}
        </span>
      </Link>
    );
  }

  return (
    <>
      <SectionCard
        title={translations("title")}
        description={translations("description")}
        actions={
          hasMore ? (
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={(event) => openWith(true, event.currentTarget)}
              className="text-muted-foreground hover:text-primary-text focus-visible:ring-ring rounded-sm text-xs font-normal focus-visible:ring-2 focus-visible:outline-none"
            >
              {translations("viewAll", { count: items.length })}
            </button>
          ) : undefined
        }
      >
        {items.length === 0 ? (
          <EmptyState compact icon="calendar" title={translations("empty")} />
        ) : (
          <div className="flex flex-col divide-y">
            {previewItems.map((item) => renderItem(item, false))}
          </div>
        )}
      </SectionCard>

      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        {sheetSelected ? (
          <SheetContent
            className="w-full overflow-y-auto sm:max-w-md"
            onCloseAutoFocus={handleCloseAutoFocus}
          >
            <SheetHeader>
              <SheetTitle>
                {translations("title")} ({items.length})
              </SheetTitle>
              <SheetDescription>{translations("description")}</SheetDescription>
            </SheetHeader>
            <div className="flex flex-1 flex-col px-4 pb-4">
              <div className="flex flex-col divide-y overflow-hidden rounded-lg border">
                {items.map((item) => renderItem(item, true))}
              </div>
            </div>
          </SheetContent>
        ) : null}
      </Sheet>
    </>
  );
}
