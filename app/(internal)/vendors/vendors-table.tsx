"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  type ColumnDef,
  type SortingState,
  type StockFeatures,
  flexRender,
  stockFeatures,
  useTable,
} from "@tanstack/react-table";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ariaSortForColumn,
  DataTableColumnHeader,
} from "@/components/data-table-column-header";
import { DataTableShell } from "@/components/data-table-shell";
import { Pagination } from "@/components/pagination";
import { ScoreBadge } from "@/components/score-badge";
import { VendorTierBadge } from "@/components/vendor-tier-badge";
import { type VendorSort } from "@/lib/schemas/vendor";
import { type ScoreThresholds } from "@/lib/utils";

import { type VendorRow } from "./vendor-rows";

const SORT_KEY_MAP: Record<string, { asc: VendorSort; desc: VendorSort }> = {
  name: { asc: "name", desc: "name-desc" },
  score: { asc: "score-asc", desc: "score-desc" },
  tier: { asc: "tier", desc: "tier-desc" },
};

function sortParamToState(sort: VendorSort): SortingState {
  for (const [columnId, { asc: ascending, desc: descending }] of Object.entries(
    SORT_KEY_MAP,
  )) {
    if (sort === ascending) return [{ id: columnId, desc: false }];
    if (sort === descending) return [{ id: columnId, desc: true }];
  }
  return [];
}

function stateToSortParam(state: SortingState): VendorSort {
  if (state.length === 0) return "name";
  const { id, desc: isDescending } = state[0];
  const sortMapping = SORT_KEY_MAP[id];
  if (!sortMapping) return "name";
  return isDescending ? sortMapping.desc : sortMapping.asc;
}

type VendorsTableProps = {
  rows: VendorRow[];
  backParam: string;
  sort: VendorSort;
  onSortChange: (sort: VendorSort) => void;
  page: number;
  pageSize: number;
  totalCount: number;
  thresholds: ScoreThresholds;
  showAssessmentData: boolean;
  onPageChange: (page: number) => void;
};

type VendorTableTranslator = (key: string) => string;
type VendorCommonTranslator = VendorTableTranslator & {
  has: (key: string) => boolean;
};

export function buildVendorTableColumns({
  listTranslations,
  commonTranslations,
  thresholds,
  showAssessmentData,
  backParam,
}: {
  listTranslations: VendorTableTranslator;
  commonTranslations: VendorCommonTranslator;
  thresholds: ScoreThresholds;
  showAssessmentData: boolean;
  backParam: string;
}): ColumnDef<StockFeatures, VendorRow>[] {
  return [
    {
      id: "name",
      accessorKey: "name",
      enableSorting: true,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={listTranslations("vendor")}
        />
      ),
      cell: ({ row }) => {
        const vendor = row.original;
        return (
          <Link href={`/vendors/${vendor.id}${backParam}`} className="block">
            <span dir="auto" className="truncate text-sm font-medium">
              {vendor.name}
            </span>
            <span className="text-muted-foreground block truncate text-xs">
              {vendor.contactEmail}
            </span>
          </Link>
        );
      },
    },
    {
      id: "tier",
      accessorKey: "tier",
      enableSorting: true,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={listTranslations("tier")}
        />
      ),
      cell: ({ row }) => {
        const tier = row.original.tier;
        return tier ? (
          <VendorTierBadge
            tier={tier}
            label={
              commonTranslations.has(`tiers.${tier}`)
                ? commonTranslations(`tiers.${tier}`)
                : tier
            }
          />
        ) : null;
      },
    },
    ...(showAssessmentData
      ? ([
          {
            id: "score",
            accessorKey: "overallScore",
            enableSorting: true,
            header: ({ column }) => (
              <DataTableColumnHeader
                column={column}
                title={listTranslations("score")}
              />
            ),
            cell: ({ row }) => (
              <ScoreBadge
                score={row.original.overallScore}
                thresholds={thresholds}
                size="sm"
              />
            ),
          },
        ] satisfies ColumnDef<StockFeatures, VendorRow>[])
      : []),
  ];
}

export function VendorsTable({
  rows,
  backParam,
  sort,
  onSortChange,
  page,
  pageSize,
  totalCount,
  thresholds,
  showAssessmentData,
  onPageChange,
}: VendorsTableProps) {
  const translations = useTranslations("Vendors.list");
  const commonTranslations = useTranslations("Common");

  const sorting = sortParamToState(sort);

  const columns = buildVendorTableColumns({
    listTranslations: translations,
    commonTranslations,
    thresholds,
    showAssessmentData,
    backParam,
  });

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
      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow key={headerGroup.id}>
              {headerGroup.headers.map((header) => (
                <TableHead
                  key={header.id}
                  className={
                    header.column.id === "name"
                      ? undefined
                      : "hidden md:table-cell"
                  }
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
              {row.getVisibleCells().map((cell) => {
                const isFirstColumn = cell.column.id === "name";
                return (
                  <TableCell
                    key={cell.id}
                    className={
                      isFirstColumn ? undefined : "hidden md:table-cell"
                    }
                  >
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                );
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </DataTableShell>
  );
}
