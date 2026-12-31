"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  Building2,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  ClipboardPenLine,
  Plus,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  getVisibleCreateMenuActions,
  type CreateMenuActionKey,
} from "@/lib/create-menu-actions";

const ICONS: Record<CreateMenuActionKey, typeof Plus> = {
  vendor: Building2,
  assessment: ClipboardCheck,
  selfAssessment: ClipboardPenLine,
  template: ClipboardList,
};

export function GlobalCreateMenu({
  permissions,
}: {
  permissions: readonly string[];
}) {
  const translations = useTranslations("Shell.createMenu");
  const visibleActions = getVisibleCreateMenuActions(permissions);
  if (visibleActions.length === 0) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" aria-label={translations("button")}>
          <Plus aria-hidden="true" className="size-4" />
          <span className="hidden sm:inline">{translations("button")}</span>
          <ChevronDown
            aria-hidden="true"
            className="hidden size-3.5 sm:inline"
          />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {visibleActions.map((action) => {
          const Icon = ICONS[action.key];
          return (
            <DropdownMenuItem key={action.key} asChild>
              <Link href={action.href}>
                <Icon aria-hidden="true" className="size-4" />
                <span>{translations(action.key)}</span>
              </Link>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
