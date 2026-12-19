"use client";

import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";

type ListPagerProps = {
  page: number;
  totalPages: number;
  disabled?: boolean;
  onPageChange: (page: number) => void;
};

export function ListPager({
  page,
  totalPages,
  disabled = false,
  onPageChange,
}: ListPagerProps) {
  const translations = useTranslations("Common.pagination");

  return (
    <div
      role="group"
      aria-label={translations("label")}
      className="flex items-center gap-2"
    >
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled || page <= 1}
        onClick={() => onPageChange(page - 1)}
      >
        {translations("previous")}
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled || page >= totalPages}
        onClick={() => onPageChange(page + 1)}
      >
        {translations("next")}
      </Button>
    </div>
  );
}
