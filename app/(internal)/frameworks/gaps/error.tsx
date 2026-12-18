"use client";

import { useTranslations } from "next-intl";

import { RouteError } from "@/components/route-error";

export default function FrameworkGapsErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const translations = useTranslations("Frameworks.gaps");

  return (
    <RouteError
      title={translations("errorTitle")}
      description={translations("errorDescription")}
      retryLabel={translations("retry")}
      error={error}
      reset={reset}
    />
  );
}
