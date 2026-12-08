"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { exportAssessmentsCsvAction } from "@/lib/actions/assessments";
import { type AssessmentFilterInput } from "@/lib/assessment-filters";
import { downloadCsv } from "@/lib/csv-download";

type AssessmentExportButtonProps = {
  filters: AssessmentFilterInput;
  disabled?: boolean;
};

export function AssessmentExportButton({
  filters,
  disabled,
}: AssessmentExportButtonProps) {
  const translations = useTranslations("Assessments.list.actions");
  const [isExporting, setIsExporting] = useState(false);

  async function handleExport() {
    setIsExporting(true);
    try {
      const csv = await exportAssessmentsCsvAction(filters);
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
      disabled={disabled || isExporting}
    >
      <Download aria-hidden="true" className="size-3.5" />
      {isExporting ? translations("exporting") : translations("export")}
    </Button>
  );
}
