"use client";

import {
  type Column,
  type RowData,
  type StockFeatures,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type DataTableColumnHeaderProps<TData extends RowData, TValue> = {
  column: Column<StockFeatures, TData, TValue>;
  title: string;
  className?: string;
};

export function ariaSortForColumn<TData extends RowData, TValue>(
  column: Column<StockFeatures, TData, TValue>,
): "ascending" | "descending" | "none" | undefined {
  if (!column.getCanSort()) {
    return undefined;
  }
  const sortDirection = column.getIsSorted();
  if (sortDirection === "asc") {
    return "ascending";
  }
  if (sortDirection === "desc") {
    return "descending";
  }
  return "none";
}

export function DataTableColumnHeader<TData extends RowData, TValue>({
  column,
  title,
  className,
}: DataTableColumnHeaderProps<TData, TValue>) {
  if (!column.getCanSort()) {
    return <div className={cn(className)}>{title}</div>;
  }

  return (
    <Button
      variant="ghost"
      size="sm"
      className={cn("-ms-3 h-8 font-semibold", className)}
      onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
    >
      <span>{title}</span>
      {column.getIsSorted() === "desc" ? (
        <ArrowDown aria-hidden="true" className="ms-1 size-3.5" />
      ) : column.getIsSorted() === "asc" ? (
        <ArrowUp aria-hidden="true" className="ms-1 size-3.5" />
      ) : (
        <ChevronsUpDown
          aria-hidden="true"
          className="text-muted-foreground ms-1 size-3.5 opacity-50"
        />
      )}
    </Button>
  );
}
