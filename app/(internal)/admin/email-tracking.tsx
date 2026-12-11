"use client";

import { type FormEvent, useActionState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { SlidersHorizontal } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AutoSubmitSelect } from "@/components/auto-submit-select";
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
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { useErrorToast } from "@/hooks/use-error-toast";
import { useServerTable } from "@/hooks/use-server-table";
import { retryEmailSendAction, fetchEmailLogsAction } from "./actions";

type EmailTrackingFormProps = {
  result: EmailLogResult;
  statuses: string[];
  types: string[];
};

const TYPE_VARIANT: Record<
  string,
  "default" | "secondary" | "destructive" | "outline"
> = {
  INVITE: "default",
  REMINDER: "secondary",
  ESCALATION: "destructive",
  TEST: "outline",
};

export function EmailTrackingForm({
  result,
  statuses,
  types,
}: EmailTrackingFormProps) {
  const translations = useTranslations("Admin.emailTracking");
  const adminTranslations = useTranslations("Admin");
  const searchParams = useSearchParams();
  const initialFilters = {
    status: searchParams.get("status") ?? "",
    type: searchParams.get("type") ?? "",
    recipient: searchParams.get("recipient") ?? "",
    fromDate: searchParams.get("fromDate") ?? "",
    toDate: searchParams.get("toDate") ?? "",
    pageSize: result.pageSize,
  };
  const {
    result: current,
    filters,
    error: loadError,
    isPending: isLoading,
    refresh,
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
    const params = new URLSearchParams(window.location.search);
    for (const key of ["status", "type", "recipient", "fromDate", "toDate"]) {
      const value = nextFilters[key as keyof typeof nextFilters];
      if (value) params.set(key, String(value));
      else params.delete(key);
    }
    if (nextPage > 1) params.set("emailLogPage", String(nextPage));
    else params.delete("emailLogPage");
    if (nextFilters.pageSize !== result.pageSize) {
      params.set("emailLogPageSize", String(nextFilters.pageSize));
    } else {
      params.delete("emailLogPageSize");
    }
    const query = params.toString();
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${query ? `?${query}` : ""}`,
    );
  }

  function handleFilterSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const pageSizeValue = Number(data.get("emailLogPageSize"));
    refresh(
      {
        status: String(data.get("status") ?? ""),
        type: String(data.get("type") ?? ""),
        recipient: String(data.get("recipient") ?? ""),
        fromDate: String(data.get("fromDate") ?? ""),
        toDate: String(data.get("toDate") ?? ""),
        pageSize:
          Number.isFinite(pageSizeValue) && pageSizeValue > 0
            ? pageSizeValue
            : result.pageSize,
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

      <FilterBar onSubmit={handleFilterSubmit}>
        <input type="hidden" name="tab" value="email-tracking" />
        <FilterField label={translations("filters.status")} htmlFor="status">
          <AutoSubmitSelect
            name="status"
            defaultValue={searchParams.get("status") ?? ""}
            key={`status-${searchParams.get("status") ?? ""}`}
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
            defaultValue={searchParams.get("type") ?? ""}
            key={`type-${searchParams.get("type") ?? ""}`}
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
            id="recipient"
            name="recipient"
            type="text"
            placeholder={translations("filters.recipientPlaceholder")}
            className="w-48"
            defaultValue={searchParams.get("recipient") ?? ""}
          />
        </FilterField>
        <FilterField label={translations("filters.from")} htmlFor="fromDate">
          <Input
            id="fromDate"
            name="fromDate"
            type="date"
            className="w-36"
            defaultValue={searchParams.get("fromDate") ?? ""}
          />
        </FilterField>
        <FilterField label={translations("filters.to")} htmlFor="toDate">
          <Input
            id="toDate"
            name="toDate"
            type="date"
            className="w-36"
            defaultValue={searchParams.get("toDate") ?? ""}
          />
        </FilterField>
        <FilterField
          label={translations("filters.rows")}
          htmlFor="emailLogPageSize"
        >
          <AutoSubmitSelect
            name="emailLogPageSize"
            defaultValue={String(pageSize)}
            id="emailLogPageSize"
            className="w-24"
            ariaLabel={translations("filters.pageSizeAria")}
            options={[
              { value: "10", label: "10" },
              { value: "25", label: "25" },
              { value: "50", label: "50" },
              { value: "100", label: "100" },
            ]}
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

      {entries.length === 0 ? (
        <EmptyState compact icon="email" title={translations("noLogs")} />
      ) : (
        <>
          <div
            aria-busy={isLoading}
            className={`border-border/60 overflow-x-auto rounded-xl border ${isLoading ? "pointer-events-none opacity-60" : ""}`}
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{translations("table.date")}</TableHead>
                  <TableHead>{translations("table.recipient")}</TableHead>
                  <TableHead>{translations("table.subject")}</TableHead>
                  <TableHead>{translations("table.type")}</TableHead>
                  <TableHead>{translations("table.status")}</TableHead>
                  <TableHead>{translations("table.detail")}</TableHead>
                  <TableHead>{translations("table.assessment")}</TableHead>
                  <TableHead>{translations("table.sentBy")}</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {entries.map((log) => (
                  <EmailLogRow key={log.id} log={log} />
                ))}
              </TableBody>
            </Table>
          </div>
          <Pagination
            page={page}
            pageSize={pageSize}
            totalCount={totalCount}
            pageParam="emailLogPage"
            summary={translations("pagination", {
              page,
              totalPages,
              total: totalCount,
            })}
            onPageChange={(nextPage) => refresh(filters, nextPage)}
          />
        </>
      )}
    </div>
  );
}

function EmailLogRow({ log }: { log: EmailLogEntry }) {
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
      <TableCell className="font-mono text-xs">{log.sentTo}</TableCell>
      <TableCell
        className="text-muted-foreground max-w-48 truncate text-xs"
        title={log.subject}
      >
        {log.subject}
      </TableCell>
      <TableCell className="p-3">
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
      <TableCell className="text-muted-foreground max-w-36 truncate text-xs">
        {log.status === "FAILED" && log.errorMessage ? (
          <span title={log.errorMessage}>{log.errorMessage}</span>
        ) : log.status === "SENT" ? (
          translations("accepted")
        ) : (
          "—"
        )}
      </TableCell>
      <TableCell className="text-xs">
        {log.assessmentId && log.assessmentTitle ? (
          <a
            href={`/assessments/${log.assessmentId}`}
            className="text-primary hover:underline"
          >
            {log.assessmentTitle}
          </a>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </TableCell>
      <TableCell className="text-muted-foreground text-xs">
        {log.sentBy?.name ?? translations("system")}
      </TableCell>
      <TableCell>
        {log.status === "FAILED" && log.type !== "RESET" ? (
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
