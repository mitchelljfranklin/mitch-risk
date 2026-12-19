"use client";

import { useTranslations } from "next-intl";

import { RouteError } from "@/components/route-error";

export default function ProfileErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const translations = useTranslations("Profile");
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
