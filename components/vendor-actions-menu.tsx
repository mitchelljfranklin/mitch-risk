"use client";

import { useState } from "react";
import { MoreHorizontal, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { deleteVendorAction } from "@/lib/actions/vendors";

export function VendorActionsMenu({
  vendorId,
  vendorName,
  assessmentCount,
}: {
  vendorId: string;
  vendorName: string;
  assessmentCount: number;
}) {
  const translations = useTranslations("Vendors.detail");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const deleteFormId = `delete-vendor-${vendorId}`;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={translations("moreActions")}
          >
            <MoreHorizontal aria-hidden="true" className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            className="text-destructive-text focus:text-destructive-text"
            onSelect={() => setConfirmOpen(true)}
          >
            <Trash2 aria-hidden="true" className="size-4" />
            {translations("delete")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <form id={deleteFormId} action={deleteVendorAction}>
        <input type="hidden" name="vendorId" value={vendorId} />
        <ConfirmDialog
          title={translations("deleteTitle")}
          description={translations("deleteDescription", {
            vendorName,
            count: assessmentCount,
          })}
          formId={deleteFormId}
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
        />
      </form>
    </>
  );
}
