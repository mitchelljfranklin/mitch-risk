"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback } from "react";

import { cn } from "@/lib/utils";
import { Tabs } from "@/components/ui/tabs";
import { resolveTab } from "@/lib/nav";

type UrlTabsProps = React.ComponentProps<typeof Tabs> & {
  defaultTab: string;
  allowedTabs: string[];
  paramName?: string;
  /** Lets the tab list scroll horizontally instead of clipping on phones. */
  scrollable?: boolean;
};

export function UrlTabs({
  defaultTab,
  allowedTabs,
  paramName = "tab",
  scrollable = false,
  className,
  children,
  ...props
}: UrlTabsProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const currentTab = resolveTab(
    searchParams.get(paramName),
    allowedTabs,
    defaultTab,
  );

  const handleValueChange = useCallback(
    (value: string) => {
      const params = new URLSearchParams(searchParams.toString());
      params.set(paramName, value);
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    },
    [router, pathname, searchParams, paramName],
  );

  return (
    <Tabs
      {...props}
      value={currentTab}
      onValueChange={handleValueChange}
      className={
        scrollable
          ? cn(
              "max-w-full [&>[data-slot=tabs-list]]:max-w-full [&>[data-slot=tabs-list]]:overflow-x-auto [&>[data-slot=tabs-list]]:pb-0.5",
              className,
            )
          : className
      }
    >
      {children}
    </Tabs>
  );
}
