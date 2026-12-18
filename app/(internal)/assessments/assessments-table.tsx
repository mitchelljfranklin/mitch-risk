"use client";

import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import {
  type ColumnDef,
  type SortingState,
  type StockFeatures,
  flexRender,
  stockFeatures,
  useTable,
} from "@tanstack/react-table";

import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AssessmentStatusBadge } from "@/components/assessment-status-badge";
import {
  ariaSortForColumn,
  DataTableColumnHeader,
} from "@/components/data-table-column-header";
import { DataTableShell } from "@/components/data-table-shell";
import { Pagination } from "@/components/pagination";
import { ProgressBar } from "@/components/progress-bar";
import { ScoreBadge } from "@/components/score-badge";
import { type ScoreThresholds } from "@/lib/utils";
import {
  type AssessmentSort,
  isAssessmentOverdue,
} from "@/lib/schemas/assessment";

import { type AssessmentRow } from "./assessment-rows";

const SORT_KEY_MAP: Record<
  string,
  { asc: AssessmentSort; desc: AssessmentSort }
> = {
  created: { asc: "created-asc", desc: "created" },
  vendor: { asc: "vendor", desc: "vendor-desc" },
  score: { asc: "score-asc", desc: "score-desc" },
  status: { asc: "status", desc: "status-desc" },
  dueDate: { asc: "due-asc", desc: "due-desc" },
};

const COLUMN_CELL_CLASSES: Record<string, string> = {
  created: "xl:w-[27%]",
  vendor: "hidden md:table-cell xl:w-[16%]",
  status: "hidden sm:table-cell xl:w-[17%]",
  progress: "hidden lg:table-cell xl:w-[15%]",
  score: "hidden sm:table-cell xl:w-[9%]",
  dueDate: "hidden md:table-cell xl:w-[16%]",
};

type ProgressTone = "accent" | "info" | "success" | "warning" | "muted";

function progressTone(status: string): ProgressTone {
  if (status === "COMPLETED") return "success";
  if (status === "DRAFT") return "muted";
  if (status === "SENT") return "warning";
  if (status === "SUBMITTED" || status === "UNDER_REVIEW") return "info";
  return "accent";
}

function sortParamToState(sort: AssessmentSort | undefined): SortingState {
  if (!sort) return [{ id: "created", desc: true }];
  for (const [columnId, mapping] of Object.entries(SORT_KEY_MAP)) {
    if (sort === mapping.asc) return [{ id: columnId, desc: false }];
    if (sort === mapping.desc) return [{ id: columnId, desc: true }];
  }
  return [{ id: "created", desc: true }];
}

function stateToSortParam(state: SortingState): AssessmentSort {
  if (state.length === 0) return "created";
  const { id, desc } = state[0];
  const mapping = SORT_KEY_MAP[id];
  if (!mapping) return "created";
  return desc ? mapping.desc : mapping.asc;
}

type AssessmentsTableProps = {
  rows: AssessmentRow[];
  backParam: string;
  sort: AssessmentSort;
  canViewVendors: boolean;
  thresholds: ScoreThresholds;
  onSortChange: (sort: AssessmentSort) => void;
  page: number;
  pageSize: number;
  totalCount: number;
  onPageChange: (page: number) => void;
};

export function AssessmentsTable({
  rows,
  backParam,
  sort,
  canViewVendors,
  thresholds,
  onSortChange,
  page,
  pageSize,
  totalCount,
  onPageChange,
}: AssessmentsTableProps) {
  const translations = useTranslations("Assessments.list");
  const commonTranslations = useTranslations("Common");
  const dateFormatter = useFormatter();

  const sorting = sortParamToState(sort);

  const columns: ColumnDef<StockFeatures, AssessmentRow>[] = [
    {
      id: "created",
      accessorKey: "title",
      enableSorting: true,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={translations("columns.assessment")}
        />
      ),
      cell: ({ row }) => {
        const assessment = row.original;
        const templateLabel = assessment.templateName
          ? `${assessment.templateName}${
              assessment.templateVersion !== null
                ? ` v${assessment.templateVersion}`
                : ""
            }`
          : translations("noTemplate");
        return (
          <Link
            href={`/assessments/${assessment.id}${backParam}`}
            className="block max-w-[28rem]"
          >
            <span className="block truncate text-sm font-medium">
              {assessment.title}
            </span>
            <span className="text-muted-foreground block truncate text-xs">
              {templateLabel} ·{" "}
              {translations("questionCount", {
                count: assessment.questionCount,
              })}
            </span>
          </Link>
        );
      },
    },
    {
      id: "vendor",
      accessorKey: "vendorName",
      enableSorting: true,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={translations("columns.vendor")}
        />
      ),
      cell: ({ row }) => {
        const assessment = row.original;
        const tierLabel = assessment.vendorTier
          ? commonTranslations.has(`tiers.${assessment.vendorTier}`)
            ? commonTranslations(`tiers.${assessment.vendorTier}`)
            : assessment.vendorTier
          : null;
        const vendorSummary = (
          <>
            <span className="block truncate text-sm font-medium">
              {assessment.vendorName}
            </span>
            {tierLabel ? (
              <span className="text-muted-foreground block truncate text-xs">
                {tierLabel}
              </span>
            ) : null}
          </>
        );
        if (!canViewVendors) {
          return <span className="block max-w-[14rem]">{vendorSummary}</span>;
        }
        return (
          <Link
            href={`/vendors/${assessment.vendorId}`}
            className="block max-w-[14rem]"
          >
            {vendorSummary}
          </Link>
        );
      },
    },
    {
      id: "status",
      accessorKey: "status",
      enableSorting: true,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={translations("columns.status")}
        />
      ),
      cell: ({ row }) => {
        const assessment = row.original;
        const overdue = isAssessmentOverdue(
          assessment.dueDate,
          assessment.status,
        );
        return (
          <span className="inline-flex flex-wrap items-center gap-1">
            {overdue ? (
              <Badge variant="destructive">{translations("overdue")}</Badge>
            ) : null}
            <AssessmentStatusBadge status={assessment.status} />
          </span>
        );
      },
    },
    {
      id: "progress",
      accessorKey: "progress",
      enableSorting: false,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={translations("columns.progress")}
        />
      ),
      cell: ({ row }) => {
        const assessment = row.original;
        return (
          <div className="flex min-w-[120px] items-center gap-2">
            <div className="flex-1">
              <ProgressBar
                value={assessment.progress}
                label={translations("columns.progress")}
                tone={progressTone(assessment.status)}
              />
            </div>
            <span className="text-muted-foreground w-9 text-end text-xs tabular-nums">
              {assessment.progress}%
            </span>
          </div>
        );
      },
    },
    {
      id: "score",
      accessorKey: "score",
      enableSorting: true,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={translations("columns.score")}
        />
      ),
      cell: ({ row }) => (
        <ScoreBadge
          score={row.original.score}
          thresholds={thresholds}
          size="sm"
        />
      ),
    },
    {
      id: "dueDate",
      accessorKey: "dueDate",
      enableSorting: true,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={translations("columns.due")}
        />
      ),
      cell: ({ row }) => (
        <span className="text-muted-foreground text-sm">
          {row.original.dueDate
            ? dateFormatter.dateTime(new Date(row.original.dueDate), {
                day: "2-digit",
                month: "short",
                year: "numeric",
                timeZone: "UTC",
              })
            : "—"}
        </span>
      ),
    },
  ];

  const table = useTable({
    data: rows,
    columns,
    features: stockFeatures,
    manualSorting: true,
    manualPagination: true,
    onSortingChange: (updater) => {
      const nextSorting =
        typeof updater === "function" ? updater(sorting) : updater;
      onSortChange(stateToSortParam(nextSorting));
    },
    state: {
      sorting,
      pagination: { pageIndex: page - 1, pageSize },
    },
    pageCount: Math.max(1, Math.ceil(totalCount / pageSize)),
  });

  return (
    <DataTableShell
      footer={
        <Pagination
          page={page}
          pageSize={pageSize}
          totalCount={totalCount}
          itemLabel={translations("items")}
          showRange
          onPageChange={onPageChange}
        />
      }
    >
      <Table className="xl:table-fixed">
        <TableHeader>
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow key={headerGroup.id}>
              {headerGroup.headers.map((header) => (
                <TableHead
                  key={header.id}
                  className={COLUMN_CELL_CLASSES[header.column.id] ?? ""}
                  aria-sort={ariaSortForColumn(header.column)}
                >
                  {header.isPlaceholder
                    ? null
                    : flexRender(
                        header.column.columnDef.header,
                        header.getContext(),
                      )}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map((row) => (
            <TableRow key={row.id}>
              {row.getVisibleCells().map((cell) => (
                <TableCell
                  key={cell.id}
                  className={COLUMN_CELL_CLASSES[cell.column.id] ?? ""}
                >
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </DataTableShell>
  );
}
