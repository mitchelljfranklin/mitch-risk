"use client";

import { useState, type FormEvent } from "react";
import { CircleCheck, MoreHorizontal, OctagonX, Save } from "lucide-react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Toaster } from "@/components/ui/sonner";

export function StyleGuideInteractions() {
  const [sheetOpen, setSheetOpen] = useState(false);

  function handleSheetSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSheetOpen(false);
    toast.success("Changes saved");
  }

  function handleDelete(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    toast.success("Item deleted");
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={() => setSheetOpen(true)}>
          Open editor sheet
        </Button>
        <form id="style-guide-delete-form" onSubmit={handleDelete}>
          <ConfirmDialog
            title="Delete this item?"
            description="This is the shared destructive confirmation pattern. The confirm action is tied to the form id."
            confirmLabel="Delete"
            formId="style-guide-delete-form"
          >
            <Button type="button" variant="destructive">
              Delete item
            </Button>
          </ConfirmDialog>
        </form>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="outline">
              <MoreHorizontal aria-hidden="true" className="size-4" />
              Row actions
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem onSelect={() => toast.success("Edit selected")}>
              Edit
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => toast.success("Sign-in disabled")}
            >
              Disable sign-in
            </DropdownMenuItem>
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => toast.error("Delete requires confirmation")}
            >
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button type="button" onClick={() => toast.success("Changes saved")}>
          <CircleCheck aria-hidden="true" className="size-4" />
          Show success toast
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => toast.error("Something went wrong")}
        >
          <OctagonX aria-hidden="true" className="size-4" />
          Show error toast
        </Button>
      </div>

      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Edit vendor</SheetTitle>
            <SheetDescription>
              Slide-over editors keep the page in context. Use the
              certifications manager as the reference implementation.
            </SheetDescription>
          </SheetHeader>
          <form
            id="style-guide-sheet-form"
            onSubmit={handleSheetSubmit}
            className="flex flex-1 flex-col gap-4 px-4"
          >
            <div className="grid gap-2">
              <Label htmlFor="style-guide-vendor-name">Vendor name</Label>
              <Input
                id="style-guide-vendor-name"
                defaultValue="Acme Logistics"
              />
            </div>
            <SheetFooter className="px-0">
              <Button type="submit">
                <Save aria-hidden="true" className="size-4" />
                Save
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setSheetOpen(false)}
              >
                Cancel
              </Button>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>

      <Toaster />
    </>
  );
}
