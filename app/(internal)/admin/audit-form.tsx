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
import {
  auditFieldLabel,
  auditFieldTranslationKeys,
} from "@/lib/audit-changes";
import { csvEscape } from "@/lib/utils";
import { useErrorToast } from "@/hooks/use-error-toast";
import { useServerTable } from "@/hooks/use-server-table";
import { fetchAuditLogsAction } from "./actions";
import type { Prisma } from "../../../prisma/generated/prisma/client";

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function AuditMeta({ meta }: { meta: Prisma.JsonValue }) {
  const translations = useTranslations();

  if (Array.isArray(meta)) {
    return <>{meta.map(String).join(", ")}</>;
  }
  if (!isRecord(meta)) {
    return <>{String(meta ?? "")}</>;
  }

  const changes = Array.isArray(meta.changes) ? meta.changes.map(String) : [];
  const values = isRecord(meta.values) ? meta.values : {};
  const rows: ReactNode[] = [];

  const fieldLabel = (field: string): string => {
    for (const key of auditFieldTranslationKeys(field)) {
      if (translations.has(key)) {
        return translations(key);
      }
    }
    return auditFieldLabel(field);
  };

  const valueLabel = (value: unknown): string => {
    if (value === null || value === undefined) {
      return translations("Admin.audit.emptyValue");
    }
    if (typeof value === "boolean") {
      return translations(value ? "Admin.audit.yes" : "Admin.audit.no");
    }
    return String(value);
  };

  if (changes.length > 0) {
    rows.push(
      <div key="changes" className="flex flex-col gap-0.5">
        {changes.map((field) => {
          const attachmentName =
            field === "attachment" && typeof meta.fileName === "string"
              ? meta.fileName
              : null;
          if (attachmentName) {
            return (
              <span key={`change-${field}`} className="break-words">
                {translations("Admin.audit.attachmentLabel", {
                  name: attachmentName,
                })}
              </span>
            );
          }
          const change = Object.hasOwn(values, field)
            ? values[field]
            : undefined;
          const hasChange = isRecord(change);
          return (
            <span key={`change-${field}`} className="break-words">
              <span className="font-medium">{fieldLabel(field)}</span>
              {hasChange ? (
                <>
                  {": "}
                  <span>{valueLabel(change.from)}</span>
                  {" → "}
                  <span>{valueLabel(change.to)}</span>
                </>
              ) : null}
            </span>
          );
        })}
      </div>,
    );
  }

  if (typeof meta.decision === "string") {
    const key = `Admin.audit.decisions.${meta.decision}`;
    rows.push(
      <span key="decision">
        {translations.has(key)
          ? translations(key)
          : meta.decision.toLowerCase()}
      </span>,
    );
  }
  if (typeof meta.note === "string" && meta.note) {
    rows.push(
      <span key="note" className="break-words">
        {translations("Admin.audit.note", { note: meta.note })}
      </span>,
    );
  }
  if (typeof meta.resolutionNote === "string" && meta.resolutionNote) {
    rows.push(
      <span key="resolution" className="break-words">
        {translations("Admin.audit.resolutionNote", {
          note: meta.resolutionNote,
        })}
      </span>,
    );
  }
  if (
    typeof meta.fileName === "string" &&
    meta.fileName &&
    !changes.includes("attachment")
  ) {
    rows.push(
      <span key="file">
        {translations("Admin.audit.attachmentLabel", { name: meta.fileName })}
      </span>,
    );
  }
  if (typeof meta.visibility === "string" && typeof meta.excerpt === "string") {
    const visibilityKey = `Admin.audit.visibilities.${meta.visibility}`;
    const visibility = translations.has(visibilityKey)
      ? translations(visibilityKey)
      : meta.visibility.toLowerCase();
    rows.push(
      <span key="comment" className="break-words">
        {translations("Admin.audit.commentLabel", {
          visibility,
          excerpt: meta.excerpt,
        })}
      </span>,
    );
  }
  if (typeof meta.status === "string" && !changes.includes("status")) {
    rows.push(
      <span key="status">
        {translations("Admin.audit.statusLabel", { status: meta.status })}
      </span>,
    );
  }
  if (
    Array.isArray(meta.addedPermissions) &&
    meta.addedPermissions.length > 0
  ) {
    rows.push(
      <span
        key="addedPermissions"
        title={meta.addedPermissions.map(String).join(", ")}
      >
        {translations("Admin.audit.permissionsAdded", {
          count: meta.addedPermissions.length,
        })}
      </span>,
    );
  }
  if (
    Array.isArray(meta.removedPermissions) &&
    meta.removedPermissions.length > 0
  ) {
    rows.push(
      <span
        key="removedPermissions"
        title={meta.removedPermissions.map(String).join(", ")}
      >
        {translations("Admin.audit.permissionsRemoved", {
          count: meta.removedPermissions.length,
        })}
      </span>,
    );
  }
  if (typeof meta.change === "string") {
    const key = `Admin.audit.changes.${meta.change}`;
    rows.push(
      <span key="change">
        {translations.has(key)
          ? translations(key)
          : meta.change.replace(/_/g, " ")}
      </span>,
    );
  }
  if (typeof meta.newRole === "string") {
    rows.push(
      <span key="newRole">
        {translations("Admin.audit.newRole", { role: meta.newRole })}
      </span>,
    );
  }
  if (typeof meta.version === "string" && meta.version) {
    rows.push(
      <span key="version">
        {translations("Admin.audit.versionLabel", { version: meta.version })}
      </span>,
    );
  }
  if (typeof meta.message === "string" && meta.message) {
    rows.push(
      <span key="message" className="break-words">
        {meta.message}
      </span>,
    );
  }
  if (typeof meta.provider === "string" && meta.provider) {
    rows.push(
      <span key="provider">
        {translations("Admin.audit.loginProvider", {
          provider: meta.provider,
        })}
      </span>,
    );
  }
  if (typeof meta.ip === "string" && meta.ip) {
    rows.push(
      <span key="ip">
        {translations("Admin.audit.loginIp", { ip: meta.ip })}
      </span>,
    );
  }
  if (typeof meta.userAgent === "string" && meta.userAgent) {
    rows.push(
      <span key="userAgent" className="break-all">
        {translations("Admin.audit.loginUserAgent", {
          userAgent: meta.userAgent.slice(0, 120),
        })}
      </span>,
    );
  }

  if (rows.length === 0) {
    return null;
  }
  return <div className="flex flex-col gap-0.5">{rows}</div>;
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

  function replaceUrl(nextFilters: typeof filters, nextPage: number) {
    const params = new URLSearchParams(window.location.search);
    for (const key of ["action", "userId", "fromDate", "toDate"]) {
      const value = nextFilters[key as keyof typeof nextFilters];
      if (value) params.set(key, String(value));
      else params.delete(key);
    }
    if (nextPage > 1) params.set("auditPage", String(nextPage));
    else params.delete("auditPage");
    if (nextFilters.pageSize !== result.pageSize) {
      params.set("auditPageSize", String(nextFilters.pageSize));
    } else {
      params.delete("auditPageSize");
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
                const header = `${translations("csvHeader")}\n`;
                const rows = entries
                  .map((log) =>
                    [
                      new Date(log.createdAt).toISOString(),
                      log.user.name,
                      actionLabel(log.action),
                      log.entityType ?? "",
                      log.entityId ?? "",
                    ]
                      .map((value) => csvEscape(value))
                      .join(","),
                  )
                  .join("\n");
                const blob = new Blob([header + rows], {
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
                </TableRow>
              </TableHeader>
              <TableBody>
                {entries.map((log) => {
                  const entityHref =
                    log.entityExists && log.entityId && log.entityType
                      ? entityLink(log.entityType, log.entityId)
                      : null;
                  const entityLabel = log.entityName ?? translations("deleted");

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
                        <div className="flex flex-col gap-0.5">
                          {log.entityId && log.entityType ? (
                            entityHref ? (
                              <Link
                                href={entityHref}
                                className="text-primary hover:underline"
                              >
                                {entityLabel}
                              </Link>
                            ) : (
                              <span>{entityLabel}</span>
                            )
                          ) : (
                            <span>{log.entityType ?? "—"}</span>
                          )}
                          {log.meta ? (
                            <div className="text-muted-foreground/60">
                              <AuditMeta meta={log.meta} />
                            </div>
                          ) : null}
                        </div>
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
            onPageChange={(nextPage) => refresh(filters, nextPage)}
          />
        </>
      )}
    </div>
  );
}
