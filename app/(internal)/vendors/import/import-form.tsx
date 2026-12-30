"use client";

import { useActionState, useState, useEffect, startTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Stepper,
  StepperContent,
  StepperIndicator,
  StepperItem,
  StepperLabel,
  StepperList,
  StepperNext,
  StepperPrevious,
  StepperSeparator,
  StepperTrigger,
} from "@/components/ui/stepper";
import { useFormToast } from "@/hooks/use-form-toast";
import { downloadCsv } from "@/lib/csv-download";
import { parseCsvWithHeaders } from "@/lib/csv-parser";
import {
  importVendorsAction,
  type VendorsImportState,
} from "@/lib/actions/vendors";
import { Download } from "lucide-react";

const CSV_TEMPLATE = [
  "id,name,externalid,contactname,contactemail,owneremail,tier,website,notes,servicedescription,datasensitivity,contractrenewaldate,contractvalue,geographicrisk,tags",
  ',Acme Corp,ERP-V-001,John Doe,john@acme.com,,CRITICAL,https://acme.com,Our payment processor,Handles all payment processing,CONFIDENTIAL,2026-12-31,HIGH,MEDIUM,"saas, critical"',
  ",Beta Ltd,ERP-V-002,Jane Smith,jane@beta.com,,HIGH,https://beta.com,Cloud hosting provider,Infrastructure as a Service,INTERNAL,,MEDIUM,LOW,cloud",
  ",Gamma Inc,,,admin@gamma.com,,MEDIUM,,,Marketing analytics tool,PUBLIC,2026-06-15,LOW,NONE,",
].join("\n");

export function ImportVendorsForm({
  successHref,
}: {
  successHref: string | null;
}) {
  const [resetKey, setResetKey] = useState(0);
  return (
    <ImportVendorsFormContent
      key={resetKey}
      successHref={successHref}
      onReset={() => setResetKey((current) => current + 1)}
    />
  );
}

function ImportVendorsFormContent({
  successHref,
  onReset,
}: {
  successHref: string | null;
  onReset: () => void;
}) {
  const router = useRouter();
  const translations = useTranslations("VendorImport");
  const commonTranslations = useTranslations("Common");
  const [state, formAction, isPending] = useActionState(
    importVendorsAction,
    undefined as VendorsImportState,
  );
  const [rawText, setRawText] = useState<string | null>(null);
  const [parsedRows, setParsedRows] = useState<Record<string, string>[]>([]);
  const [previewHeaders, setPreviewHeaders] = useState<string[]>([]);
  const [selectionVersion, setSelectionVersion] = useState(0);
  const [submittedVersion, setSubmittedVersion] = useState<number | null>(null);
  const currentResult =
    submittedVersion === selectionVersion && !isPending ? state : undefined;

  useFormToast(state as { ok: boolean; message?: string } | undefined);

  useEffect(() => {
    if (state?.ok && state.errors.length === 0 && successHref) {
      router.push(successHref);
    }
  }, [state, router, successHref]);

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setSelectionVersion((current) => current + 1);
    const reader = new FileReader();
    reader.onload = () => {
      const text = reader.result as string;
      setRawText(text);
      const rows = parseCsvWithHeaders(text);
      setParsedRows(rows);
      setPreviewHeaders(rows.length > 0 ? Object.keys(rows[0]) : []);
    };
    reader.readAsText(file);
  }

  async function handleImport() {
    if (!rawText || isPending || currentResult?.ok) return;
    setSubmittedVersion(selectionVersion);
    const blob = new Blob([rawText], { type: "text/csv;charset=utf-8" });
    const file = new File([blob], "import.csv", { type: "text/csv" });
    const formData = new FormData();
    formData.set("file", file);
    startTransition(() => {
      formAction(formData);
    });
  }

  return (
    <Stepper defaultValue="upload" className="flex flex-col gap-6">
      <StepperList
        aria-label={commonTranslations("progressSteps")}
        className="mx-auto flex w-fit items-center gap-2"
      >
        <StepperItem value="upload" defaultTrigger={false}>
          <StepperTrigger className="flex flex-col items-center gap-1">
            <StepperIndicator className="flex size-8 items-center justify-center rounded-full border-2 text-sm font-medium" />
            <StepperLabel className="text-xs font-medium">
              {translations("steps.upload")}
            </StepperLabel>
          </StepperTrigger>
          <StepperSeparator className="bg-muted-foreground/20 mx-2 h-0.5 w-12" />
        </StepperItem>
        <StepperItem value="confirm" defaultTrigger={false}>
          <StepperTrigger className="flex flex-col items-center gap-1">
            <StepperIndicator className="flex size-8 items-center justify-center rounded-full border-2 text-sm font-medium" />
            <StepperLabel className="text-xs font-medium">
              {translations("steps.review")}
            </StepperLabel>
          </StepperTrigger>
        </StepperItem>
      </StepperList>

      <StepperContent value="upload" className="flex flex-col gap-4">
        <FormField
          label={translations("csvFile")}
          htmlFor="file"
          helpText={translations("columnsHelp")}
        >
          <Input
            id="file"
            type="file"
            accept=".csv"
            required
            onChange={handleFileChange}
          />
        </FormField>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-6 w-fit px-1.5 text-xs"
          onClick={() =>
            downloadCsv(CSV_TEMPLATE, "vendor-import-template.csv")
          }
        >
          <Download aria-hidden="true" className="size-3" />
          {translations("template")}
        </Button>

        {parsedRows.length > 0 ? (
          <div>
            <p className="text-muted-foreground mb-2 text-sm">
              {translations("found", { count: parsedRows.length })}
            </p>
            <div className="max-h-64 overflow-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    {previewHeaders.map((header) => (
                      <TableHead key={header} className="text-xs">
                        {header}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {parsedRows.slice(0, 10).map((row, index) => (
                    <TableRow key={index}>
                      {previewHeaders.map((header) => (
                        <TableCell
                          key={header}
                          className="max-w-32 truncate text-xs"
                        >
                          {row[header] || "—"}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            {parsedRows.length > 10 ? (
              <p className="text-muted-foreground mt-1 text-xs">
                {translations("showingFirst", {
                  count: parsedRows.length,
                })}
              </p>
            ) : null}
          </div>
        ) : null}

        <StepperNext asChild>
          <Button
            size="sm"
            className="w-fit"
            disabled={parsedRows.length === 0}
          >
            {translations("next")}
          </Button>
        </StepperNext>
      </StepperContent>

      <StepperContent value="confirm" className="flex flex-col gap-4">
        <div className="rounded-md border p-4">
          <p className="text-sm">
            {translations("aboutToImport", { count: parsedRows.length })}
          </p>
          <p className="text-muted-foreground mt-1 text-xs">
            {translations("skippedNote")}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <StepperPrevious
            asChild
            onClick={(event) => {
              if (currentResult?.ok) {
                event.preventDefault();
                onReset();
              }
            }}
          >
            <Button variant="outline" size="sm">
              {translations("back")}
            </Button>
          </StepperPrevious>
          {currentResult?.ok ? (
            <Button size="sm" variant="outline" onClick={onReset}>
              {translations("importAnother")}
            </Button>
          ) : (
            <Button size="sm" disabled={isPending} onClick={handleImport}>
              {isPending
                ? translations("importing")
                : translations("importVendors")}
            </Button>
          )}
        </div>

        {currentResult && !currentResult.ok ? (
          <p className="text-destructive text-sm" role="alert">
            {currentResult.error}
          </p>
        ) : null}
        {currentResult?.ok ? (
          <p className="text-sm" role="status">
            {currentResult.message}
          </p>
        ) : null}
        {currentResult?.errors && currentResult.errors.length > 0 ? (
          <ul
            className="text-destructive list-disc space-y-1 ps-4 text-xs"
            role="alert"
          >
            {currentResult.errors.map((error, index) => (
              <li key={`${index}-${error}`}>{error}</li>
            ))}
          </ul>
        ) : null}
      </StepperContent>
    </Stepper>
  );
}
