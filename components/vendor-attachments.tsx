"use client";

import { useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { SubmitButton } from "@/components/ui/submit-button";
import {
  addVendorAttachmentAction,
  removeVendorAttachmentAction,
} from "@/lib/actions/vendors";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/empty-state";
import { FileUp, Trash2 } from "lucide-react";

type AttachmentData = {
  id: string;
  fileName: string;
  displayName: string | null;
  sizeBytes: number;
  createdAt: string;
};

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kilobytes = bytes / 1024;
  if (kilobytes < 1024) return `${Math.round(kilobytes)} KB`;
  return `${(kilobytes / 1024).toFixed(1)} MB`;
}

export function VendorAttachments({
  vendorId,
  attachments,
}: {
  vendorId: string;
  attachments?: AttachmentData[];
}) {
  const translations = useTranslations("Vendors.attachments");
  const dateFormatter = useFormatter();
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  async function submitUpload(formData: FormData) {
    setUploadError(null);
    setIsUploading(true);
    const result = await addVendorAttachmentAction(formData);
    setIsUploading(false);
    if (!result.ok) setUploadError(result.message);
  }

  function handleDrag(event: React.DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    setDragActive(event.type === "dragenter" || event.type === "dragover");
  }

  function handleDrop(event: React.DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    setDragActive(false);
    const file = event.dataTransfer.files?.[0];
    if (!file) return;
    const formData = new FormData();
    formData.append("vendorId", vendorId);
    formData.append("attachmentFile", file);
    void submitUpload(formData);
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">{translations("title")}</span>
      </div>

      {(attachments ?? []).length > 0 ? (
        <div className="flex flex-col divide-y rounded-lg border">
          {(attachments ?? []).map((attachment) => (
            <div
              key={attachment.id}
              className="flex items-center justify-between gap-3 p-3"
            >
              <div className="flex min-w-0 flex-col">
                <a
                  href={`/api/attachments/${attachment.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary-text truncate text-sm hover:underline"
                >
                  {attachment.displayName ?? attachment.fileName} ↗
                </a>
                <span className="text-muted-foreground text-xs">
                  {formatFileSize(attachment.sizeBytes)} ·{" "}
                  {dateFormatter.dateTime(new Date(attachment.createdAt), {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                  })}
                </span>
              </div>
              <form action={removeVendorAttachmentAction} className="shrink-0">
                <input type="hidden" name="vendorId" value={vendorId} />
                <input
                  type="hidden"
                  name="attachmentId"
                  value={attachment.id}
                />
                <SubmitButton
                  type="submit"
                  variant="ghost"
                  size="sm"
                  className="h-auto p-1"
                  aria-label={translations("removeAria")}
                >
                  <Trash2 className="size-3.5" />
                </SubmitButton>
              </form>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          compact
          icon="vendors"
          title={translations("emptyTitle")}
          description={translations("emptyDescription")}
        />
      )}

      <Separator />

      <form action={submitUpload} className="flex flex-col gap-2">
        <input type="hidden" name="vendorId" value={vendorId} />
        <div
          role="button"
          tabIndex={0}
          onDragEnter={handleDrag}
          onDragOver={handleDrag}
          onDragLeave={handleDrag}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              inputRef.current?.click();
            }
          }}
          className={cn(
            "flex flex-col items-center justify-center gap-1 rounded-md border-2 border-dashed p-4 transition-colors",
            dragActive
              ? "border-primary bg-primary/5"
              : "border-muted-foreground/25 hover:border-muted-foreground/50",
          )}
        >
          <FileUp className="text-muted-foreground size-5" />
          <span className="text-muted-foreground text-xs">
            {translations("dropHint")}
          </span>
          <Input
            ref={inputRef}
            id="vendor-file"
            name="attachmentFile"
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx"
            required
            className="hidden"
          />
        </div>

        {uploadError ? (
          <p className="text-destructive text-xs" role="alert">
            {uploadError}
          </p>
        ) : null}

        <Button
          type="submit"
          variant="outline"
          size="sm"
          disabled={isUploading}
        >
          <FileUp className="size-3.5" />
          {isUploading ? translations("uploading") : translations("upload")}
        </Button>
      </form>
    </div>
  );
}
