"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { clampPageToTotal } from "@/lib/pagination";

type PaginationProps = {
  page: number;
  pageSize: number;
  totalCount: number;
  pageParam?: string;
  itemLabel: string;
  showRange?: boolean;
  summary?: ReactNode;
  variant?: "default" | "inline";
  onPageChange?: (page: number) => void;
};

export function Pagination({
  page,
  pageSize,
  totalCount,
  pageParam = "page",
  itemLabel,
  showRange = false,
  summary,
  variant = "default",
  onPageChange,
}: PaginationProps) {
  const translations = useTranslations("Common.pagination");
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const currentPage = clampPageToTotal(page, pageSize, totalCount);
  const start = totalCount === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const end = Math.min(currentPage * pageSize, totalCount);

  function hrefForPage(targetPage: number): string {
    const params = new URLSearchParams(searchParams.toString());
    params.set(pageParam, String(targetPage));
    return `${pathname}?${params.toString()}`;
  }

  if (totalCount === 0) return null;

  const summaryContent = summary
    ? summary
    : showRange
      ? translations("showingRange", {
          start,
          end,
          totalCount,
          itemLabel,
        })
      : translations("pageOf", {
          page: currentPage,
          totalPages,
          totalCount,
          itemLabel,
        });
  const previousButton =
    currentPage > 1 ? (
      onPageChange ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onPageChange(currentPage - 1)}
        >
          {translations("previous")}
        </Button>
      ) : (
        <Button asChild variant="outline" size="sm">
          <Link href={hrefForPage(currentPage - 1)} rel="prev">
            {translations("previous")}
          </Link>
        </Button>
      )
    ) : (
      <Button type="button" variant="outline" size="sm" disabled>
        {translations("previous")}
      </Button>
    );
  const nextButton =
    currentPage < totalPages ? (
      onPageChange ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onPageChange(currentPage + 1)}
        >
          {translations("next")}
        </Button>
      ) : (
        <Button asChild variant="outline" size="sm">
          <Link href={hrefForPage(currentPage + 1)} rel="next">
            {translations("next")}
          </Link>
        </Button>
      )
    ) : (
      <Button type="button" variant="outline" size="sm" disabled>
        {translations("next")}
      </Button>
    );

  if (variant === "inline") {
    return (
      <div className="flex flex-wrap items-center gap-1.5" aria-live="polite">
        {previousButton}
        <span className="text-muted-foreground px-1 text-xs tabular-nums">
          {summaryContent}
        </span>
        {nextButton}
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between gap-3">
      <p className="text-muted-foreground text-xs" aria-live="polite">
        {summaryContent}
      </p>
      <div className="flex items-center gap-2">
        {previousButton}
        {nextButton}
      </div>
    </div>
  );
}
