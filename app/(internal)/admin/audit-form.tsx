"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { Download, SlidersHorizontal } from "lucide-react";
import { type FormEvent, type ReactNode } from "react";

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
import { AUDIT_ACTION_LABELS, type AuditLogResult } from "@/lib/db/audit-types";
import { type AuditLogEntry } from "@/lib/db/audit-types";
import {
  buildAuditMetaSections,
  formatAuditMetaRows,
  type AuditMetaRow,
} from "@/lib/audit-meta";
import { csvEscape } from "@/lib/utils";
import { replaceFilterQuery } from "@/lib/nav";
import { useErrorToast } from "@/hooks/use-error-toast";
import { useServerTable } from "@/hooks/use-server-table";
import { fetchAuditLogsAction } from "./actions";

function entityLink(entityType: string, entityId: string): string | null {
  switch (entityType) {
    case "Vendor":
      return `/vendors/${entityId}`;
    case "Assessment":
      return `/assessments/${entityId}`;
    case "Template":
      return `/templates/${entityId}`;
    case "Framework":
      return `/frameworks/${entityId}`;
    case "User":
      return `/admin/users`;
    case "Role":
      return `/admin/roles`;
    case "ApiKey":
      return `/admin/api`;
    case "Webhook":
      return `/admin/webhooks`;
    case "NotificationLog":
      return `/admin/email-tracking`;
    case "TrustCenter":
      return `/trust-center`;
    case "Control":
      return `/frameworks`;
    case "CustomerResponsibilityAction":
      return `/risk-register`;
    default:
      return null;
  }
}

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

export function AuditForm({ result, actions, users }: AuditFormProps) {
  const translations = useTranslations("Admin.audit");
  const adminTranslations = useTranslations("Admin");
  const metaTranslations = useTranslations();
  const dateFormatter = useFormatter();
  const searchParams = useSearchParams();
  const initialFilters = {
    action: searchParams.get("action") ?? "",
    userId: searchParams.get("userId") ?? "",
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
    getLatestFilters,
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
    translations.has(`actions.${action}`)
      ? translations(`actions.${action}`)
      : (AUDIT_ACTION_LABELS[action] ?? action);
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
        auditPageSize:
          nextFilters.pageSize !== result.pageSize
            ? String(nextFilters.pageSize)
            : undefined,
      },
      { page: nextPage, pageParam: "auditPage" },
    );
  }

  function handleFilterSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const pageSizeValue = Number(data.get("auditPageSize"));
    refresh(
      {
        action: String(data.get("action") ?? ""),
        userId: String(data.get("userId") ?? ""),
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
      <FilterBar onSubmit={handleFilterSubmit}>
        <input type="hidden" name="tab" value="audit" />
        <FilterField label={translations("action")} htmlFor="action">
          <AutoSubmitSelect
            name="action"
            defaultValue={searchParams.get("action") ?? ""}
            key={`action-${searchParams.get("action") ?? ""}`}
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
            defaultValue={searchParams.get("userId") ?? ""}
            key={`userId-${searchParams.get("userId") ?? ""}`}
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
            id="fromDate"
            name="fromDate"
            type="date"
            className="w-36"
            defaultValue={searchParams.get("fromDate") ?? ""}
          />
        </FilterField>
        <FilterField label={translations("to")} htmlFor="toDate">
          <Input
            id="toDate"
            name="toDate"
            type="date"
            className="w-36"
            defaultValue={searchParams.get("toDate") ?? ""}
          />
        </FilterField>
        <FilterField label={translations("rows")} htmlFor="auditPageSize">
          <AutoSubmitSelect
            name="auditPageSize"
            defaultValue={String(pageSize)}
            id="auditPageSize"
            className="w-24"
            ariaLabel={translations("pageSizeLabel")}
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
              onClick={() => {
                const header = [
                  translations("date"),
                  translations("user"),
                  translations("action"),
                  translations("entity"),
                  translations("details"),
                  translations("client"),
                ]
                  .map((value) => csvEscape(value))
                  .join(",");
                const rows = entries
                  .map((log) => {
                    const described = describeEntry(log);
                    return [
                      new Date(log.createdAt).toISOString(),
                      log.user.name,
                      actionLabel(log.action),
                      described.entity,
                      formatAuditMetaRows(described.details) ||
                        translations("emptyValue"),
                      formatAuditMetaRows(described.client) ||
                        translations("emptyValue"),
                    ]
                      .map((value) => csvEscape(value))
                      .join(",");
                  })
                  .join("\n");
                const blob = new Blob([`${header}\n${rows}`], {
                  type: "text/csv",
                });
                const anchor = document.createElement("a");
                anchor.href = URL.createObjectURL(blob);
                anchor.download = "audit-page.csv";
                anchor.click();
                URL.revokeObjectURL(anchor.href);
              }}
            >
              {translations("currentPage")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </FilterBar>

      {entries.length === 0 ? (
        <EmptyState compact icon="audit" title={translations("empty")} />
      ) : (
        <>
          <div
            aria-busy={isLoading}
            className={`border-border/60 overflow-x-auto rounded-xl border ${isLoading ? "pointer-events-none opacity-60" : ""}`}
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{translations("date")}</TableHead>
                  <TableHead>{translations("user")}</TableHead>
                  <TableHead>{translations("action")}</TableHead>
                  <TableHead>{translations("entity")}</TableHead>
                  <TableHead>{translations("details")}</TableHead>
                  <TableHead>{translations("client")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {entries.map((log) => {
                  const entityHref =
                    log.entityExists && log.entityId && log.entityType
                      ? entityLink(log.entityType, log.entityId)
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
                      <TableCell className="font-medium">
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
                      <TableCell className="text-muted-foreground text-xs">
                        {entityHref ? (
                          <Link
                            href={entityHref}
                            className="text-primary hover:underline"
                          >
                            {described.entity}
                          </Link>
                        ) : (
                          <span>{described.entity}</span>
                        )}
                      </TableCell>
                      <TableCell className="text-muted-foreground text-xs">
                        <AuditMetaCell
                          rows={described.details}
                          emptyLabel={translations("emptyValue")}
                        />
                      </TableCell>
                      <TableCell className="text-muted-foreground text-xs">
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
          </div>
          <Pagination
            page={page}
            pageSize={pageSize}
            totalCount={totalCount}
            pageParam="auditPage"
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
