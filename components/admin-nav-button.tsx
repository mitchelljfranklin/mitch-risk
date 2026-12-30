"use client";

import { Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";

// Header entry point into the admin area. Rendered only when the user holds
// at least one admin permission (the server layout gates it); the icon
// highlights while anywhere under /admin.
export function AdminNavButton({
  updateAvailable = false,
}: {
  updateAvailable?: boolean;
}) {
  const translations = useTranslations("Shell.header");
  const pathname = usePathname();
  const isActive = pathname === "/admin" || pathname.startsWith("/admin/");
  const accessibleLabel = updateAvailable
    ? `${translations("admin")} — ${translations("updateAvailable")}`
    : translations("admin");

  return (
    <Button
      variant="outline"
      size="icon"
      type="button"
      asChild
      aria-label={accessibleLabel}
    >
      <Link
        href="/admin"
        className={
          isActive ? "border-primary text-primary-text relative" : "relative"
        }
      >
        <Settings aria-hidden="true" className="size-4" />
        {updateAvailable ? (
          <span
            aria-hidden="true"
            className="bg-destructive absolute -end-1 -top-1 size-2 rounded-full"
            title={translations("updateAvailable")}
          />
        ) : null}
        <span className="sr-only">{accessibleLabel}</span>
      </Link>
    </Button>
  );
}
