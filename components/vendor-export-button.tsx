"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useTranslations } from "next-intl";
import { exportAllVendorsCsvAction } from "@/lib/actions/vendors";
import { buildVendorCsv, type VendorCsvRow } from "@/lib/vendor-csv";
import { Download } from "lucide-react";

function downloadCsv(csv: string, filename: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function VendorExportButton({
  currentVendors,
}: {
  currentVendors: VendorCsvRow[];
}) {
  const translations = useTranslations("Vendors.export");
  const [isExporting, setIsExporting] = useState(false);

  async function exportAllVendors() {
    setIsExporting(true);
    try {
      const csv = await exportAllVendorsCsvAction();
      downloadCsv(csv, "vendors-export.csv");
    } catch {
      toast.error(translations("failed"));
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm">
          <Download className="size-3.5" />
          {translations("button")}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem
          disabled={isExporting}
          onClick={() => void exportAllVendors()}
        >
          {translations("all")}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() =>
            downloadCsv(
              buildVendorCsv(currentVendors),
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
