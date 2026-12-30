"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { Download, SlidersHorizontal } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { type AuditLogEntry, type AuditLogResult } from "@/lib/db/audit-types";
import { auditEntityLink } from "@/lib/audit-entity-links";
import {
  auditActionLabel,
  buildAuditCsv,
  buildAuditMetaSections,
  type AuditMetaRow,
} from "@/lib/audit-meta";
import { downloadCsv } from "@/lib/csv-download";
import { filterQueryDiffers, replaceFilterQuery } from "@/lib/nav";
import { LIST_PAGE_SIZES, serialiseListPageSize } from "@/lib/pagination";
import { parseAuditLogFilters } from "@/lib/schemas/list-filters";
import { useErrorToast } from "@/hooks/use-error-toast";
import { useServerTable } from "@/hooks/use-server-table";
import { fetchAuditLogsAction } from "./actions";

function AuditMetaCell({
  rows,
  emptyLabel,
}: {
  rows: AuditMetaRow[];
  emptyLabel: string;
}) {
  if (rows.length === 0) {
    return <span className="text-muted-foreground">{emptyLabel}</span>;
  }

  return (
    <div className="flex flex-col gap-0.5">
      {rows.map((row) => (
        <span
          key={row.key}
          title={row.title}
          className={row.breakAll ? "break-all" : "break-words"}
        >
          {row.segments.map((segment, index) =>
            segment.emphasis ? (
              <span key={`${row.key}-${index}`} className="font-medium">
                {segment.text}
              </span>
            ) : (
              <span key={`${row.key}-${index}`}>{segment.text}</span>
            ),
          )}
        </span>
      ))}
    </div>
  );
}

type AuditFormProps = {
  result: AuditLogResult;
  actions: string[];
  users: { id: string; name: string }[];
  permissions: string[];
};

const ACTION_VARIANT: Record<
  string,
  "default" | "secondary" | "destructive" | "outline"
> = {
  LOGIN: "default",
  LOGOUT: "default",
  SEND_ASSESSMENT: "secondary",
  REVIEW_DECISION: "outline",
  UPDATE_ASSESSMENT: "outline",
  CREATE_USER: "secondary",
  DISABLE_USER: "destructive",
  ENABLE_USER: "default",
  CHANGE_ROLE: "outline",
  RESET_PASSWORD: "destructive",
  API_KEY_CREATED: "secondary",
  API_KEY_REVOKED: "destructive",
  API_KEY_ENABLED: "default",
  API_KEY_DELETED: "destructive",
  CREATE_WEBHOOK: "secondary",
  DELETE_WEBHOOK: "destructive",
  ENABLE_WEBHOOK: "default",
  DISABLE_WEBHOOK: "outline",
  UPDATE_TRUST_CENTER: "secondary",
  DELETE_TRUST_CENTER: "destructive",
  MOVE_TRUST_CENTER: "outline",
  UPDATE_SETTINGS: "outline",
};

export function AuditForm({
  result,
  actions,
  users,
  permissions,
}: AuditFormProps) {
  const translations = useTranslations("Admin.audit");
  const adminTranslations = useTranslations("Admin");
  const metaTranslations = useTranslations();
  const dateFormatter = useFormatter();
  const searchParams = useSearchParams();
  const [inputResetKey, setInputResetKey] = useState(0);
  const rawInitialFilters = {
    action: searchParams.get("action") ?? "",
    userId: searchParams.get("userId") ?? "",
    fromDate: searchParams.get("fromDate") ?? "",
    toDate: searchParams.get("toDate") ?? "",
    auditPageSize: searchParams.get("auditPageSize") ?? "",
    auditPage: searchParams.get("auditPage") ?? "",
  };
  const safeInitialFilters = parseAuditLogFilters({
    action: searchParams.get("action"),
    userId: searchParams.get("userId"),
    fromDate: searchParams.get("fromDate"),
    toDate: searchParams.get("toDate"),
    pageSize: searchParams.get("auditPageSize") ?? result.pageSize,
    page: 1,
  });
  const initialFilters = {
    action: safeInitialFilters.action,
    userId: safeInitialFilters.userId,
    fromDate: safeInitialFilters.fromDate,
    toDate: safeInitialFilters.toDate,
    pageSize: safeInitialFilters.pageSize,
  };
  const normalisedInitialFilters = {
    action: initialFilters.action,
    userId: initialFilters.userId,
    fromDate: initialFilters.fromDate,
    toDate: initialFilters.toDate,
    auditPageSize: serialiseListPageSize(initialFilters.pageSize) ?? "",
    auditPage: result.page > 1 ? String(result.page) : "",
  };
  const [initialUrlNormalization] = useState(() => ({
    shouldNormalize: filterQueryDiffers(
      rawInitialFilters,
      normalisedInitialFilters,
    ),
    filters: {
      action: initialFilters.action,
      userId: initialFilters.userId,
      fromDate: initialFilters.fromDate,
      toDate: initialFilters.toDate,
      auditPageSize: serialiseListPageSize(initialFilters.pageSize),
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
      fetchAuditLogsAction({
        action: nextFilters.action || undefined,
        userId: nextFilters.userId || undefined,
        fromDate: nextFilters.fromDate || undefined,
        toDate: nextFilters.toDate || undefined,
        page: nextPage,
        pageSize: nextFilters.pageSize,
      }),
    syncUrl: (nextFilters, nextPage) => replaceUrl(nextFilters, nextPage),
  });
  const { entries, totalCount, page, pageSize } = current;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const actionLabel = (action: string) =>
    auditActionLabel(action, metaTranslations);
  const hasFilters =
    Boolean(filters.action) ||
    Boolean(filters.userId) ||
    Boolean(filters.fromDate) ||
    Boolean(filters.toDate);
  const loadErrorMessage = adminTranslations("error.description");
  useErrorToast(loadError, loadErrorMessage);

  function describeEntry(log: AuditLogEntry) {
    const { details, client } = buildAuditMetaSections(
      log.meta,
      metaTranslations,
    );
    const entity =
      log.entityId && log.entityType
        ? (log.entityName ?? translations("deleted"))
        : (log.entityType ?? translations("emptyValue"));

    return { entity, details, client };
  }

  function replaceUrl(nextFilters: typeof filters, nextPage: number) {
    replaceFilterQuery(
      {
        action: nextFilters.action,
        userId: nextFilters.userId,
        fromDate: nextFilters.fromDate,
        toDate: nextFilters.toDate,
        auditPageSize: serialiseListPageSize(nextFilters.pageSize),
      },
      { page: nextPage, pageParam: "auditPage" },
    );
  }

  useEffect(() => {
    if (!initialUrlNormalization.shouldNormalize) return;
    replaceFilterQuery(initialUrlNormalization.filters, {
      page: initialUrlNormalization.page,
      pageParam: "auditPage",
    });
  }, [initialUrlNormalization]);

  function handleFilterSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const rawFilters = {
      action: String(data.get("action") ?? ""),
      userId: String(data.get("userId") ?? ""),
      fromDate: String(data.get("fromDate") ?? ""),
      toDate: String(data.get("toDate") ?? ""),
      pageSize: Number(data.get("auditPageSize")),
    };
    const safeFilters = parseAuditLogFilters({ ...rawFilters, page: 1 });
    const filtersChanged =
      safeFilters.action !== rawFilters.action ||
      safeFilters.userId !== rawFilters.userId ||
      safeFilters.fromDate !== rawFilters.fromDate ||
      safeFilters.toDate !== rawFilters.toDate ||
      safeFilters.pageSize !== rawFilters.pageSize;
    if (filtersChanged) {
      setInputResetKey((current) => current + 1);
    }
    refresh(
      {
        action: safeFilters.action,
        userId: safeFilters.userId,
        fromDate: safeFilters.fromDate,
        toDate: safeFilters.toDate,
        pageSize: safeFilters.pageSize,
      },
      1,
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <FilterBar
        key={`${formResetKey}:${inputResetKey}`}
        embedded
        onSubmit={handleFilterSubmit}
      >
        <input type="hidden" name="tab" value="audit" />
        <FilterField label={translations("action")} htmlFor="action">
          <AutoSubmitSelect
            name="action"
            defaultValue={filters.action}
            key={`action-${filters.action}`}
            emptyOptionLabel={translations("allActions")}
            id="action"
            className="w-44"
            ariaLabel={translations("actionFilterLabel")}
            options={actions.map((action) => ({
              value: action,
              label: actionLabel(action),
            }))}
          />
        </FilterField>
        <FilterField label={translations("user")} htmlFor="userId">
          <AutoSubmitSelect
            name="userId"
            defaultValue={filters.userId}
            key={`userId-${filters.userId}`}
            emptyOptionLabel={translations("allUsers")}
            id="userId"
            className="w-44"
            ariaLabel={translations("userFilterLabel")}
            options={users.map((user) => ({
              value: user.id,
              label: user.name,
            }))}
          />
        </FilterField>
        <FilterField label={translations("from")} htmlFor="fromDate">
          <Input
            key={`fromDate-${filters.fromDate}`}
            id="fromDate"
            name="fromDate"
            type="date"
            className="w-36"
            defaultValue={filters.fromDate}
          />
        </FilterField>
        <FilterField label={translations("to")} htmlFor="toDate">
          <Input
            key={`toDate-${filters.toDate}`}
            id="toDate"
            name="toDate"
            type="date"
            className="w-36"
            defaultValue={filters.toDate}
          />
        </FilterField>
        <FilterField label={translations("rows")} htmlFor="auditPageSize">
          <AutoSubmitSelect
            name="auditPageSize"
            defaultValue={String(filters.pageSize)}
            key={`auditPageSize-${filters.pageSize}`}
            id="auditPageSize"
            className="w-24"
            ariaLabel={translations("pageSizeLabel")}
            options={LIST_PAGE_SIZES.map((size) => ({
              value: String(size),
              label: String(size),
            }))}
          />
        </FilterField>
        <Button type="submit" variant="outline" size="sm">
          <SlidersHorizontal aria-hidden="true" className="size-4" />
          {translations("filter")}
        </Button>
        {hasFilters ? (
          <Button asChild variant="ghost" size="sm">
            <Link href="/admin/audit">{translations("clear")}</Link>
          </Button>
        ) : null}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="outline" size="sm">
              <Download aria-hidden="true" className="size-4" />
              {translations("export")}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem
              onClick={() => {
                const params = new URLSearchParams(window.location.search);
                params.set("format", "csv");
                params.delete("tab");
                params.delete("page");
                params.delete("pageSize");
                params.delete("auditPage");
                params.delete("auditPageSize");
                const url = `/api/v1/audit?${params.toString()}`;
                const anchor = document.createElement("a");
                anchor.href = url;
                anchor.download = "audit-export.csv";
                anchor.click();
              }}
            >
              {translations("allResults")}
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() =>
                downloadCsv(
                  buildAuditCsv(entries, metaTranslations),
                  "audit-page.csv",
                )
              }
            >
              {translations("currentPage")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </FilterBar>

      {entries.length === 0 && totalCount === 0 ? (
        <EmptyState compact icon="audit" title={translations("empty")} />
      ) : (
        <>
          <TableFrame busy={isLoading} embedded>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{translations("date")}</TableHead>
                  <TableHead className="hidden lg:table-cell">
                    {translations("user")}
                  </TableHead>
                  <TableHead>{translations("action")}</TableHead>
                  <TableHead className="hidden md:table-cell">
                    {translations("entity")}
                  </TableHead>
                  <TableHead className="hidden xl:table-cell">
                    {translations("details")}
                  </TableHead>
                  <TableHead className="hidden xl:table-cell">
                    {translations("client")}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {entries.map((log) => {
                  const entityHref =
                    log.entityExists && log.entityId && log.entityType
                      ? auditEntityLink(
                          log.entityType,
                          log.entityId,
                          permissions,
                        )
                      : null;
                  const described = describeEntry(log);

                  return (
                    <TableRow key={log.id}>
                      <TableCell className="text-muted-foreground text-xs whitespace-nowrap">
                        {dateFormatter.dateTime(log.createdAt, {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </TableCell>
                      <TableCell className="hidden font-medium lg:table-cell">
                        {log.user.name}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={ACTION_VARIANT[log.action] ?? "outline"}
                          className="text-xs"
                        >
                          {actionLabel(log.action)}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-muted-foreground hidden text-xs md:table-cell">
                        {entityHref ? (
                          <Link
                            href={entityHref}
                            className="text-primary-text hover:underline"
                          >
                            {described.entity}
                          </Link>
                        ) : (
                          <span>{described.entity}</span>
                        )}
                      </TableCell>
                      <TableCell className="text-muted-foreground hidden text-xs xl:table-cell">
                        <AuditMetaCell
                          rows={described.details}
                          emptyLabel={translations("emptyValue")}
                        />
                      </TableCell>
                      <TableCell className="text-muted-foreground hidden text-xs xl:table-cell">
                        <AuditMetaCell
                          rows={described.client}
                          emptyLabel={translations("emptyValue")}
                        />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableFrame>
          <Pagination
            page={page}
            pageSize={pageSize}
            totalCount={totalCount}
            pageParam="auditPage"
            itemLabel={translations("rows")}
            summary={translations("pageSummary", {
              page,
              totalPages,
              totalCount,
            })}
            onPageChange={(nextPage) => refresh(getLatestFilters(), nextPage)}
          />
        </>
      )}
    </div>
  );
}
