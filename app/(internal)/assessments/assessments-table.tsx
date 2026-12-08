"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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
import { DataTableColumnHeader } from "@/components/data-table-column-header";
import { DataTableShell } from "@/components/data-table-shell";
import { Pagination } from "@/components/pagination";
import { ProgressBar } from "@/components/progress-bar";
import { ScoreBadge } from "@/components/score-badge";
import { type AssessmentSort } from "@/lib/db/assessments";
import { isAssessmentOverdue } from "@/lib/schemas/assessment";

type AssessmentRow = {
  id: string;
  title: string;
  status: string;
  progress: number;
  score: number | null;
  dueDate: string | null;
  vendorId: string;
  vendorName: string;
  vendorTier: string | null;
  templateName: string | null;
  templateVersion: number | null;
  questionCount: number;
};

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
  if (status === "SENT" || status === "UNDER_REVIEW") return "warning";
  if (status === "SUBMITTED") return "info";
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
  assessments: AssessmentRow[];
  backParam: string;
  initialSort: AssessmentSort | undefined;
  page: number;
  pageSize: number;
  totalCount: number;
};

export function AssessmentsTable({
  assessments,
  backParam,
  initialSort,
  page,
  pageSize,
  totalCount,
}: AssessmentsTableProps) {
  const router = useRouter();
  const translations = useTranslations("Assessments.list");
  const commonTranslations = useTranslations("Common");
  const dateFormatter = useFormatter();

  const [sorting, setSorting] = useState<SortingState>(() =>
    sortParamToState(initialSort),
  );
  const mountedRef = useRef(false);

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    const params = new URLSearchParams(window.location.search);
    params.set("sort", stateToSortParam(sorting));
    params.delete("page");
    router.replace(`?${params.toString()}`, { scroll: false });
  }, [sorting, router]);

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
        return (
          <Link
            href={`/vendors/${assessment.vendorId}`}
            className="block max-w-[14rem]"
          >
            <span className="block truncate text-sm font-medium">
              {assessment.vendorName}
            </span>
            {tierLabel ? (
              <span className="text-muted-foreground block truncate text-xs">
                {tierLabel}
              </span>
            ) : null}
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
      cell: ({ row }) => <ScoreBadge score={row.original.score} size="sm" />,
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
    data: assessments,
    columns,
    features: stockFeatures,
    manualSorting: true,
    manualPagination: true,
    onSortingChange: setSorting,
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
