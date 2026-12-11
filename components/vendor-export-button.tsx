"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  exportAllVendorsCsvAction,
  exportVendorsPageCsvAction,
} from "@/lib/actions/vendors";
import { downloadCsv } from "@/lib/csv-download";

function currentPageFilters() {
  const params = new URLSearchParams(window.location.search);
  const pageValue = Number.parseInt(params.get("page") ?? "1", 10);

  return {
    query: params.get("query") ?? undefined,
    tier: params.get("tier") ?? undefined,
    sort: params.get("sort") ?? undefined,
    pageSize: params.get("pageSize") ?? undefined,
    page: Number.isFinite(pageValue) && pageValue > 0 ? pageValue : 1,
  };
}

export function VendorExportButton() {
  const translations = useTranslations("Vendors.export");
  const [isExporting, setIsExporting] = useState(false);

  async function runExport(buildCsv: () => Promise<string>, filename: string) {
    setIsExporting(true);
    try {
      downloadCsv(await buildCsv(), filename);
    } catch {
      toast.error(translations("failed"));
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" disabled={isExporting}>
          <Download aria-hidden="true" className="size-3.5" />
          {translations("button")}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem
          disabled={isExporting}
          onClick={() =>
            void runExport(exportAllVendorsCsvAction, "vendors-export.csv")
          }
        >
          {translations("all")}
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={isExporting}
          onClick={() =>
            void runExport(
              () => exportVendorsPageCsvAction(currentPageFilters()),
              "vendors-export-page.csv",
            )
          }
        >
          {translations("currentPage")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
