"use client";

import { useState } from "react";
import { useFormatter } from "next-intl";
import {
  type ColumnDef,
  type SortingState,
  type StockFeatures,
  flexRender,
  stockFeatures,
  useTable,
} from "@tanstack/react-table";

import { AssessmentStatusBadge } from "@/components/assessment-status-badge";
import {
  ariaSortForColumn,
  DataTableColumnHeader,
} from "@/components/data-table-column-header";
import { DataTableShell } from "@/components/data-table-shell";
import { ProgressBar } from "@/components/progress-bar";
import { ScoreBadge } from "@/components/score-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type SampleRow = {
  id: string;
  title: string;
  vendor: string;
  status: string;
  progress: number;
  score: number | null;
  dueDate: string;
};

const SAMPLE_ROWS: SampleRow[] = [
  {
    id: "1",
    title: "ISO 27001 assessment",
    vendor: "Salesforce",
    status: "IN_PROGRESS",
    progress: 64,
    score: 0.74,
    dueDate: "2026-12-18",
  },
  {
    id: "2",
    title: "SOC 2 assessment",
    vendor: "Okta",
    status: "SENT",
    progress: 25,
    score: null,
    dueDate: "2026-12-22",
  },
  {
    id: "3",
    title: "NIST CSF assessment",
    vendor: "Stripe",
    status: "COMPLETED",
    progress: 100,
    score: 0.93,
    dueDate: "2026-11-30",
  },
  {
    id: "4",
    title: "Essential Eight assessment",
    vendor: "Zendesk",
    status: "UNDER_REVIEW",
    progress: 85,
    score: 0.58,
    dueDate: "2026-12-12",
  },
];

function progressTone(status: string) {
  if (status === "COMPLETED") return "success" as const;
  if (status === "DRAFT") return "muted" as const;
  if (status === "SENT") return "warning" as const;
  if (status === "SUBMITTED" || status === "UNDER_REVIEW")
    return "info" as const;
  return "accent" as const;
}

export function StyleGuideTable() {
  const formatter = useFormatter();
  const [sorting, setSorting] = useState<SortingState>([]);

  const columns: ColumnDef<StockFeatures, SampleRow>[] = [
    {
      id: "title",
      accessorKey: "title",
      enableSorting: true,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Assessment" />
      ),
      cell: ({ row }) => (
        <span className="text-sm font-medium">{row.original.title}</span>
      ),
    },
    {
      id: "vendor",
      accessorKey: "vendor",
      enableSorting: true,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Vendor" />
      ),
      cell: ({ row }) => <span className="text-sm">{row.original.vendor}</span>,
    },
    {
      id: "status",
      accessorKey: "status",
      enableSorting: true,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Status" />
      ),
      cell: ({ row }) => <AssessmentStatusBadge status={row.original.status} />,
    },
    {
      id: "progress",
      accessorKey: "progress",
      enableSorting: false,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Progress" />
      ),
      cell: ({ row }) => (
        <div className="flex min-w-[120px] items-center gap-2">
          <div className="flex-1">
            <ProgressBar
              value={row.original.progress}
              label="Progress"
              tone={progressTone(row.original.status)}
            />
          </div>
          <span className="text-muted-foreground w-9 text-end text-xs tabular-nums">
            {row.original.progress}%
          </span>
        </div>
      ),
    },
    {
      id: "score",
      accessorKey: "score",
      enableSorting: true,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Score" />
      ),
      cell: ({ row }) => <ScoreBadge score={row.original.score} size="sm" />,
    },
    {
      id: "dueDate",
      accessorKey: "dueDate",
      enableSorting: true,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Due" />
      ),
      cell: ({ row }) => (
        <span className="text-muted-foreground text-sm">
          {formatter.dateTime(new Date(`${row.original.dueDate}T00:00:00Z`), {
            day: "2-digit",
            month: "short",
            year: "numeric",
            timeZone: "UTC",
          })}
        </span>
      ),
    },
  ];

  const table = useTable({
    data: SAMPLE_ROWS,
    columns,
    features: stockFeatures,
    state: { sorting },
    onSortingChange: setSorting,
  });

  return (
    <DataTableShell
      title="Data table"
      description="Sortable headers, status, progress, score and dates."
      footer={
        <p className="text-muted-foreground text-xs">
          Showing 4 of 4 assessments
        </p>
      }
    >
      <div className="overflow-x-auto">
        <Table className="min-w-[720px]">
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <TableHead
                    key={header.id}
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
                  <TableCell key={cell.id}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </DataTableShell>
  );
}
