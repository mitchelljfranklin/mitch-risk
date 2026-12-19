"use client";

import { LayoutGrid, List } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { LIST_VIEW_COOKIE_MAX_AGE, type ListView } from "@/lib/view-preference";
import { cn } from "@/lib/utils";

type ViewToggleProps = {
  value: ListView;
  cookieName: string;
  ariaLabel: string;
};

export function ViewToggle({ value, cookieName, ariaLabel }: ViewToggleProps) {
  const translations = useTranslations("Common.viewToggle");
  const router = useRouter();

  const setView = useCallback(
    (nextView: ListView) => {
      if (nextView === value) return;
      document.cookie = `${cookieName}=${nextView}; path=/; max-age=${LIST_VIEW_COOKIE_MAX_AGE}`;
      router.refresh();
    },
    [value, cookieName, router],
  );

  const options: { view: ListView; label: string; Icon: typeof List }[] = [
    { view: "rows", label: translations("rows"), Icon: List },
    { view: "cards", label: translations("cards"), Icon: LayoutGrid },
  ];

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="bg-muted flex items-center rounded-lg p-1"
    >
      {options.map(({ view, label, Icon }) => (
        <Button
          key={view}
          type="button"
          size="sm"
          variant="ghost"
          aria-pressed={value === view}
          title={label}
          onClick={() => setView(view)}
          className={cn(
            "h-7 px-2",
            value === view
              ? "bg-card hover:bg-card shadow-sm"
              : "text-muted-foreground",
          )}
        >
          <Icon className="size-4" />
          <span className="sr-only">{label}</span>
        </Button>
      ))}
    </div>
  );
}
