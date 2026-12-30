"use client";

import { type FormEvent, useActionState, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { SlidersHorizontal } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AutoSubmitSelect } from "@/components/auto-submit-select";
import { TableFrame } from "@/components/data-table-shell";
import { EmptyState } from "@/components/empty-state";
import { FilterBar } from "@/components/filter-bar";
import { FilterField } from "@/components/filter-field";
import { Pagination } from "@/components/pagination";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { type EmailLogEntry } from "@/lib/db/notifications-types";
import type { EmailLogResult } from "@/lib/db/notifications-types";
import { isEmailRetryable } from "@/lib/email/retry-policy";
import { filterQueryDiffers, replaceFilterQuery } from "@/lib/nav";
import { LIST_PAGE_SIZES, serialiseListPageSize } from "@/lib/pagination";
import { parseEmailLogFilters } from "@/lib/schemas/list-filters";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { useErrorToast } from "@/hooks/use-error-toast";
import { useServerTable } from "@/hooks/use-server-table";
import { retryEmailSendAction, fetchEmailLogsAction } from "./actions";

type EmailTrackingFormProps = {
  result: EmailLogResult;
  statuses: string[];
  types: string[];
  canViewAssessments: boolean;
};

const TYPE_VARIANT: Record<
  string,
  "default" | "secondary" | "destructive" | "outline"
> = {
  INVITE: "default",
  REMINDER: "secondary",
  ESCALATION: "destructive",
  BOARD_PACK: "secondary",
  TEST: "outline",
};

export function EmailTrackingForm({
  result,
  statuses,
  types,
  canViewAssessments,
}: EmailTrackingFormProps) {
  const translations = useTranslations("Admin.emailTracking");
  const adminTranslations = useTranslations("Admin");
  const searchParams = useSearchParams();
  const [inputResetKey, setInputResetKey] = useState(0);
  const rawInitialFilters = {
    status: searchParams.get("status") ?? "",
    type: searchParams.get("type") ?? "",
    recipient: searchParams.get("recipient") ?? "",
    fromDate: searchParams.get("fromDate") ?? "",
    toDate: searchParams.get("toDate") ?? "",
    emailLogPageSize: searchParams.get("emailLogPageSize") ?? "",
    emailLogPage: searchParams.get("emailLogPage") ?? "",
  };
  const safeInitialFilters = parseEmailLogFilters({
    status: searchParams.get("status"),
    type: searchParams.get("type"),
    recipient: searchParams.get("recipient"),
    fromDate: searchParams.get("fromDate"),
    toDate: searchParams.get("toDate"),
    pageSize: searchParams.get("emailLogPageSize") ?? result.pageSize,
  });
  const initialFilters = {
    status: safeInitialFilters.status,
    type: safeInitialFilters.type,
    recipient: safeInitialFilters.recipient,
    fromDate: safeInitialFilters.fromDate,
    toDate: safeInitialFilters.toDate,
    pageSize: safeInitialFilters.pageSize,
  };
  const normalisedInitialFilters = {
    status: initialFilters.status,
    type: initialFilters.type,
    recipient: initialFilters.recipient,
    fromDate: initialFilters.fromDate,
    toDate: initialFilters.toDate,
    emailLogPageSize: serialiseListPageSize(initialFilters.pageSize) ?? "",
    emailLogPage: result.page > 1 ? String(result.page) : "",
  };
  const [initialUrlNormalization] = useState(() => ({
    shouldNormalize: filterQueryDiffers(
      rawInitialFilters,
      normalisedInitialFilters,
    ),
    filters: {
      status: initialFilters.status,
      type: initialFilters.type,
      recipient: initialFilters.recipient,
      fromDate: initialFilters.fromDate,
      toDate: initialFilters.toDate,
      emailLogPageSize: serialiseListPageSize(initialFilters.pageSize),
    },
    page: result.page,
  }));
  const {
    result: current,
    filters,
    error: loadError,
    isPending: isLoading,
    refresh,
    getLatestFilters,
    formResetKey,
  } = useServerTable({
    initialResult: result,
    initialFilters,
    load: (nextFilters, nextPage) =>
      fetchEmailLogsAction({
        status: nextFilters.status || undefined,
        type: nextFilters.type || undefined,
        recipient: nextFilters.recipient || undefined,
        fromDate: nextFilters.fromDate || undefined,
        toDate: nextFilters.toDate || undefined,
        page: nextPage,
        pageSize: nextFilters.pageSize,
      }),
    syncUrl: (nextFilters, nextPage) => replaceUrl(nextFilters, nextPage),
  });
  const { entries, totalCount, page, pageSize } = current;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const hasFilters =
    Boolean(filters.status) ||
    Boolean(filters.type) ||
    Boolean(filters.recipient) ||
    Boolean(filters.fromDate) ||
    Boolean(filters.toDate);
  const loadErrorMessage = adminTranslations("error.description");
  useErrorToast(loadError, loadErrorMessage);

  function replaceUrl(nextFilters: typeof filters, nextPage: number) {
    replaceFilterQuery(
      {
        status: nextFilters.status,
        type: nextFilters.type,
        recipient: nextFilters.recipient,
        fromDate: nextFilters.fromDate,
        toDate: nextFilters.toDate,
        emailLogPageSize: serialiseListPageSize(nextFilters.pageSize),
      },
      { page: nextPage, pageParam: "emailLogPage" },
    );
  }

  useEffect(() => {
    if (!initialUrlNormalization.shouldNormalize) return;
    replaceFilterQuery(initialUrlNormalization.filters, {
      page: initialUrlNormalization.page,
      pageParam: "emailLogPage",
    });
  }, [initialUrlNormalization]);

  function handleFilterSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const rawFilters = {
      status: String(data.get("status") ?? ""),
      type: String(data.get("type") ?? ""),
      recipient: String(data.get("recipient") ?? ""),
      fromDate: String(data.get("fromDate") ?? ""),
      toDate: String(data.get("toDate") ?? ""),
      pageSize: Number(data.get("emailLogPageSize")),
    };
    const safeFilters = parseEmailLogFilters({
      ...rawFilters,
      page: 1,
    });
    const filtersChanged =
      safeFilters.status !== rawFilters.status ||
      safeFilters.type !== rawFilters.type ||
      safeFilters.recipient !== rawFilters.recipient ||
      safeFilters.fromDate !== rawFilters.fromDate ||
      safeFilters.toDate !== rawFilters.toDate ||
      safeFilters.pageSize !== rawFilters.pageSize;
    if (filtersChanged) {
      setInputResetKey((current) => current + 1);
    }
    refresh(
      {
        status: safeFilters.status,
        type: safeFilters.type,
        recipient: safeFilters.recipient,
        fromDate: safeFilters.fromDate,
        toDate: safeFilters.toDate,
        pageSize: safeFilters.pageSize,
      },
      1,
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="text-muted-foreground text-sm">
          {translations("description")}
        </p>
      </div>

      <FilterBar
        key={`${formResetKey}:${inputResetKey}`}
        embedded
        onSubmit={handleFilterSubmit}
      >
        <input type="hidden" name="tab" value="email-tracking" />
        <FilterField label={translations("filters.status")} htmlFor="status">
          <AutoSubmitSelect
            name="status"
            defaultValue={filters.status}
            key={`status-${filters.status}`}
            emptyOptionLabel={translations("filters.allStatuses")}
            id="status"
            className="w-32"
            ariaLabel={translations("filters.statusAria")}
            options={statuses.map((status) => ({
              value: status,
              label: translations.has(`statuses.${status}`)
                ? translations(`statuses.${status}`)
                : status,
            }))}
          />
        </FilterField>
        <FilterField label={translations("filters.type")} htmlFor="type">
          <AutoSubmitSelect
            name="type"
            defaultValue={filters.type}
            key={`type-${filters.type}`}
            emptyOptionLabel={translations("filters.allTypes")}
            id="type"
            className="w-40"
            ariaLabel={translations("filters.typeAria")}
            options={types.map((type) => ({
              value: type,
              label: translations.has(`types.${type}`)
                ? translations(`types.${type}`)
                : type,
            }))}
          />
        </FilterField>
        <FilterField
          label={translations("filters.recipient")}
          htmlFor="recipient"
        >
          <Input
            key={`recipient-${filters.recipient}`}
            id="recipient"
            name="recipient"
            type="text"
            placeholder={translations("filters.recipientPlaceholder")}
            className="w-48"
            defaultValue={filters.recipient}
          />
        </FilterField>
        <FilterField label={translations("filters.from")} htmlFor="fromDate">
          <Input
            key={`fromDate-${filters.fromDate}`}
            id="fromDate"
            name="fromDate"
            type="date"
            className="w-36"
            defaultValue={filters.fromDate}
          />
        </FilterField>
        <FilterField label={translations("filters.to")} htmlFor="toDate">
          <Input
            key={`toDate-${filters.toDate}`}
            id="toDate"
            name="toDate"
            type="date"
            className="w-36"
            defaultValue={filters.toDate}
          />
        </FilterField>
        <FilterField
          label={translations("filters.rows")}
          htmlFor="emailLogPageSize"
        >
          <AutoSubmitSelect
            name="emailLogPageSize"
            defaultValue={String(filters.pageSize)}
            key={`emailLogPageSize-${filters.pageSize}`}
            id="emailLogPageSize"
            className="w-24"
            ariaLabel={translations("filters.pageSizeAria")}
            options={LIST_PAGE_SIZES.map((size) => ({
              value: String(size),
              label: String(size),
            }))}
          />
        </FilterField>
        <Button type="submit" variant="outline" size="sm">
          <SlidersHorizontal aria-hidden="true" className="size-4" />
          {translations("filters.filter")}
        </Button>
        {hasFilters ? (
          <Button asChild variant="ghost" size="sm">
            <Link href="/admin/email-tracking">
              {translations("filters.clear")}
            </Link>
          </Button>
        ) : null}
      </FilterBar>

      {entries.length === 0 && totalCount === 0 ? (
        <EmptyState compact icon="email" title={translations("noLogs")} />
      ) : (
        <>
          <TableFrame busy={isLoading} embedded>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{translations("table.date")}</TableHead>
                  <TableHead className="hidden md:table-cell">
                    {translations("table.recipient")}
                  </TableHead>
                  <TableHead className="hidden lg:table-cell">
                    {translations("table.subject")}
                  </TableHead>
                  <TableHead className="hidden xl:table-cell">
                    {translations("table.type")}
                  </TableHead>
                  <TableHead>{translations("table.status")}</TableHead>
                  <TableHead className="hidden xl:table-cell">
                    {translations("table.detail")}
                  </TableHead>
                  <TableHead className="hidden xl:table-cell">
                    {translations("table.assessment")}
                  </TableHead>
                  <TableHead className="hidden xl:table-cell">
                    {translations("table.sentBy")}
                  </TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {entries.map((log) => (
                  <EmailLogRow
                    key={log.id}
                    log={log}
                    canViewAssessments={canViewAssessments}
                  />
                ))}
              </TableBody>
            </Table>
          </TableFrame>
          <Pagination
            page={page}
            pageSize={pageSize}
            totalCount={totalCount}
            pageParam="emailLogPage"
            itemLabel={translations("filters.rows")}
            summary={translations("pagination", {
              page,
              totalPages,
              total: totalCount,
            })}
            onPageChange={(nextPage) => refresh(getLatestFilters(), nextPage)}
          />
        </>
      )}
    </div>
  );
}

function EmailLogRow({
  log,
  canViewAssessments,
}: {
  log: EmailLogEntry;
  canViewAssessments: boolean;
}) {
  const translations = useTranslations("Admin.emailTracking");
  const dateFormatter = useFormatter();
  const [retryState, action, isPending] = useActionState(
    retryEmailSendAction,
    undefined,
  );
  useActionFeedback(retryState);

  return (
    <TableRow>
      <TableCell className="text-muted-foreground text-xs whitespace-nowrap">
        {dateFormatter.dateTime(log.sentAt, {
          day: "2-digit",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })}
      </TableCell>
      <TableCell className="hidden font-mono text-xs md:table-cell">
        {log.sentTo}
      </TableCell>
      <TableCell
        className="text-muted-foreground hidden max-w-48 truncate text-xs lg:table-cell"
        title={log.subject}
      >
        {log.subject}
      </TableCell>
      <TableCell className="hidden p-3 xl:table-cell">
        <Badge
          variant={TYPE_VARIANT[log.type] ?? "outline"}
          className="text-xs"
        >
          {translations.has(`types.${log.type}`)
            ? translations(`types.${log.type}`)
            : log.type}
        </Badge>
      </TableCell>
      <TableCell className="p-3">
        <Badge
          variant="secondary"
          className={
            log.status === "SENT"
              ? "bg-success/10 text-success-text text-xs"
              : log.status === "FAILED"
                ? "bg-destructive/10 text-destructive-text text-xs"
                : "text-xs"
          }
        >
          {translations.has(`statuses.${log.status}`)
            ? translations(`statuses.${log.status}`)
            : log.status}
        </Badge>
      </TableCell>
      <TableCell className="text-muted-foreground hidden max-w-36 truncate text-xs xl:table-cell">
        {log.status === "FAILED" && log.errorMessage ? (
          <span title={log.errorMessage}>{log.errorMessage}</span>
        ) : log.status === "SENT" ? (
          translations("accepted")
        ) : (
          "—"
        )}
      </TableCell>
      <TableCell className="hidden text-xs xl:table-cell">
        {log.assessmentId && log.assessmentTitle ? (
          canViewAssessments ? (
            <a
              href={`/assessments/${log.assessmentId}`}
              className="text-primary-text hover:underline"
            >
              {log.assessmentTitle}
            </a>
          ) : (
            <span className="text-muted-foreground">{log.assessmentTitle}</span>
          )
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </TableCell>
      <TableCell className="text-muted-foreground hidden text-xs xl:table-cell">
        {log.sentBy?.name ?? translations("system")}
      </TableCell>
      <TableCell>
        {(log.status === "FAILED" || log.status === "RETRYING") &&
        isEmailRetryable(log.type) ? (
          <form action={action} className="inline">
            <input type="hidden" name="logId" value={log.id} />
            <Button
              type="submit"
              variant="outline"
              size="sm"
              disabled={isPending}
            >
              {isPending ? translations("retrying") : translations("retry")}
            </Button>
          </form>
        ) : null}
      </TableCell>
    </TableRow>
  );
}
