"use client";

import { useTranslations } from "next-intl";

import { RouteError } from "@/components/route-error";

export default function TemplateDetailErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const translations = useTranslations("Templates.error");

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
