"use client";

import { useTranslations } from "next-intl";

import { RouteError } from "@/components/route-error";

export default function TrustCenterErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const translations = useTranslations("TrustCenterManager");
  const shellTranslations = useTranslations("Shell.error");

  return (
    <RouteError
      title={shellTranslations("title")}
      description={translations("errorDescription")}
      retryLabel={shellTranslations("retry")}
      error={error}
      reset={reset}
    />
  );
}
