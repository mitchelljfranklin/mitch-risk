"use client";

import { useTranslations } from "next-intl";

import { RouteError } from "@/components/route-error";

export default function VendorDetailErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const translations = useTranslations("Vendors.detail");
  const shellTranslations = useTranslations("Shell.error");

  return (
    <RouteError
      title={translations("errorTitle")}
      description={translations("errorDescription")}
      retryLabel={shellTranslations("retry")}
      error={error}
      reset={reset}
    />
  );
}
