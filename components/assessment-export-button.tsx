"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { exportAssessmentsCsvAction } from "@/lib/actions/assessments";
import { type AssessmentFilterInput } from "@/lib/assessment-filters";
import { downloadCsv } from "@/lib/csv-download";

function currentFilters(): AssessmentFilterInput {
  const params = new URLSearchParams(window.location.search);
  const overdue = params.get("overdue");
  const scope = params.get("scope");

  return {
    query: params.get("query") ?? undefined,
    status: params.get("status") ?? undefined,
    vendorId: params.get("vendorId") ?? undefined,
    from: params.get("from") ?? undefined,
    to: params.get("to") ?? undefined,
    scope:
      scope ?? (overdue === "1" || overdue === "on" ? "overdue" : undefined),
    sort: params.get("sort") ?? undefined,
  };
}

export function AssessmentExportButton() {
  const translations = useTranslations("Assessments.list.actions");
  const [isExporting, setIsExporting] = useState(false);

  async function handleExport() {
    setIsExporting(true);
    try {
      const csv = await exportAssessmentsCsvAction(currentFilters());
      downloadCsv(csv, "assessments-export.csv");
    } catch {
      toast.error(translations("exportFailed"));
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={() => void handleExport()}
      disabled={isExporting}
    >
      <Download aria-hidden="true" className="size-3.5" />
      {isExporting ? translations("exporting") : translations("export")}
    </Button>
  );
}
