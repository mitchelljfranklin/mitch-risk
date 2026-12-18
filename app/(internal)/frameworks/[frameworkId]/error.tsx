"use client";

import { useTranslations } from "next-intl";

import { RouteError } from "@/components/route-error";

export default function FrameworkErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const translations = useTranslations("Frameworks.error");

  return (
    <RouteError
      title={translations("title")}
      description={translations("description")}
      retryLabel={translations("retry")}
      error={error}
      reset={reset}
    />
  );
}
