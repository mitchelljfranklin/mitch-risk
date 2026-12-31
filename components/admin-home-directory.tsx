"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronRight, RotateCcw, Search } from "lucide-react";

import { SectionCard } from "@/components/section-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/empty-state";
import { cn } from "@/lib/utils";

export type AdminHomeDirectoryHintTone = "ok" | "warn" | "muted";

export type AdminHomeDirectorySection = {
  href: string;
  label: string;
  hint?: string;
  hintTone?: AdminHomeDirectoryHintTone;
  keywords?: readonly string[];
};

export type AdminHomeDirectoryGroup = {
  key: string;
  label: string;
  sections: AdminHomeDirectorySection[];
};

const HINT_TONE_CLASS: Record<AdminHomeDirectoryHintTone, string> = {
  ok: "text-success-text",
  warn: "text-warning-text",
  muted: "text-muted-foreground",
};

function sectionMatchesQuery(
  section: AdminHomeDirectorySection,
  groupLabel: string,
  normalizedQuery: string,
): boolean {
  const searchableValues = [
    section.label,
    section.hint ?? "",
    section.keywords?.join(" ") ?? "",
    groupLabel,
  ];
  return searchableValues.some((value) =>
    value.toLowerCase().includes(normalizedQuery),
  );
}

function filterGroups(
  groups: AdminHomeDirectoryGroup[],
  normalizedQuery: string,
): AdminHomeDirectoryGroup[] {
  if (!normalizedQuery) {
    return groups;
  }
  const filtered: AdminHomeDirectoryGroup[] = [];
  for (const group of groups) {
    const sections = group.sections.filter((section) =>
      sectionMatchesQuery(section, group.label, normalizedQuery),
    );
    if (sections.length > 0) {
      filtered.push({ ...group, sections });
    }
  }
  return filtered;
}

export function AdminHomeDirectory({
  groups,
}: {
  groups: AdminHomeDirectoryGroup[];
}) {
  const translations = useTranslations("Admin.home.directory");
  const [query, setQuery] = useState("");
  const normalizedQuery = query.trim().toLowerCase();
  const totalSections = useMemo(
    () => groups.reduce((total, group) => total + group.sections.length, 0),
    [groups],
  );
  const filteredGroups = useMemo(
    () => filterGroups(groups, normalizedQuery),
    [groups, normalizedQuery],
  );
  const visibleSections = filteredGroups.reduce(
    (total, group) => total + group.sections.length,
    0,
  );
  const announcedCount = normalizedQuery ? visibleSections : totalSections;

  return (
    <SectionCard
      title={translations("title")}
      description={translations("description")}
    >
      <div className="flex flex-col gap-4">
        <div className="relative max-w-xl">
          <Search
            aria-hidden="true"
            className="text-muted-foreground pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2"
          />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={translations("searchPlaceholder")}
            aria-label={translations("searchLabel")}
            className="ps-9"
          />
        </div>
        <p className="sr-only" role="status" aria-live="polite">
          {translations("resultCount", { count: announcedCount })}
        </p>

        {filteredGroups.length === 0 ? (
          <EmptyState
            compact
            icon="sections"
            title={translations("empty")}
            action={
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setQuery("")}
              >
                <RotateCcw aria-hidden="true" className="size-4" />
                {translations("clear")}
              </Button>
            }
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredGroups.map((group) => (
              <section
                key={group.key}
                className="border-border/60 bg-muted/20 min-w-0 rounded-xl border p-4"
              >
                <h3 className="mb-1 text-sm font-semibold" dir="auto">
                  {group.label}
                </h3>
                <ul className="divide-border/60 divide-y">
                  {group.sections.map((section) => (
                    <li key={section.href}>
                      <Link
                        href={section.href}
                        className="focus-visible:ring-ring/50 group flex items-start justify-between gap-2 rounded-md py-2 outline-none focus-visible:ring-2"
                      >
                        <span className="min-w-0">
                          <span className="block text-sm font-medium">
                            {section.label}
                          </span>
                          {section.hint ? (
                            <span
                              className={cn(
                                "block text-xs",
                                HINT_TONE_CLASS[section.hintTone ?? "muted"],
                              )}
                              dir="auto"
                            >
                              {section.hint}
                            </span>
                          ) : null}
                        </span>
                        <ChevronRight
                          aria-hidden="true"
                          className="text-muted-foreground mt-0.5 size-4 shrink-0 rtl:rotate-180"
                        />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </SectionCard>
  );
}
