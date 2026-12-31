"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  ADMIN_SECTION_GROUPS,
  type AdminSection,
  canAccessAdminSection,
} from "@/lib/admin-nav";
import {
  hasOpenModal,
  isCommandPaletteShortcut,
  isEditableEventTarget,
  isRichTextTarget,
} from "@/lib/keyboard";
import { PERMISSIONS, hasPermission, type Permission } from "@/lib/permissions";

type PaletteItem = {
  id: string;
  href: string;
  permission?: Permission;
  permissions?: Permission[];
  labelKey?: string;
  subtitleKey?: string;
  section?: AdminSection;
  groupKey?: string;
};

type AdminPaletteItem = PaletteItem & {
  section: AdminSection;
  groupKey: string;
};

type ResolvedPaletteItem = PaletteItem & {
  label: string;
  subtitle: string;
};

const WORKSPACE_ITEMS: PaletteItem[] = [
  {
    id: "dashboard",
    href: "/dashboard",
    permission: PERMISSIONS.VENDORS_VIEW,
  },
  {
    id: "portfolioOverview",
    href: "/reports/portfolio",
    permission: PERMISSIONS.VENDORS_VIEW,
  },
  {
    id: "vendors",
    href: "/vendors",
    permission: PERMISSIONS.VENDORS_VIEW,
  },
  {
    id: "assessments",
    href: "/assessments",
    permission: PERMISSIONS.ASSESSMENTS_VIEW,
  },
  {
    id: "riskRegister",
    href: "/risk-register",
    permission: PERMISSIONS.ASSESSMENTS_VIEW,
    labelKey: "workspace.riskRegister",
    subtitleKey: "workspace.groups.risk",
  },
  {
    id: "selfAssessment",
    href: "/self-assessment",
    permissions: [PERMISSIONS.ASSESSMENTS_CREATE, PERMISSIONS.ASSESSMENTS_EDIT],
    labelKey: "workspace.selfAssessment",
    subtitleKey: "workspace.groups.risk",
  },
  {
    id: "frameworks",
    href: "/frameworks",
    permission: PERMISSIONS.FRAMEWORKS_VIEW,
  },
  {
    id: "templates",
    href: "/templates",
    permission: PERMISSIONS.TEMPLATES_VIEW,
  },
  {
    id: "trustCenter",
    href: "/trust-center",
    permission: PERMISSIONS.TRUSTCENTER_MANAGE,
    labelKey: "workspace.trustCenter",
    subtitleKey: "workspace.groups.manage",
  },
  { id: "profile", href: "/profile", permission: PERMISSIONS.PROFILE_VIEW },
  { id: "apiDocs", href: "/docs", permission: PERMISSIONS.API_MANAGE },
];

const ADMIN_ITEMS: AdminPaletteItem[] = ADMIN_SECTION_GROUPS.flatMap((group) =>
  group.sections.map((section) => ({
    id: `admin-${section.key}`,
    href: section.href,
    section,
    groupKey: group.key,
  })),
);

function fuzzyMatch(item: ResolvedPaletteItem, query: string): boolean {
  const lower = query.toLowerCase();
  const tokens = lower.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;
  const target = `${item.label} ${item.subtitle}`.toLowerCase();
  return tokens.every((token) => target.includes(token));
}

type CommandPaletteProps = {
  permissions: string[];
};

export function KeyboardShortcuts({ permissions }: CommandPaletteProps) {
  const translations = useTranslations("Shell.commandPalette");
  const shellTranslations = useTranslations("Shell");
  const adminTranslations = useTranslations("Shell.admin");
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const resolvedItems = useMemo(
    () => [
      ...WORKSPACE_ITEMS.map((item) => ({
        ...item,
        label: item.labelKey
          ? shellTranslations(item.labelKey)
          : translations(`items.${item.id}.label`),
        subtitle: item.subtitleKey
          ? shellTranslations(item.subtitleKey)
          : translations(`items.${item.id}.subtitle`),
      })),
      ...ADMIN_ITEMS.map((item) => ({
        ...item,
        label: adminTranslations(`sections.${item.section.key}`),
        subtitle: adminTranslations(`groups.${item.groupKey}`),
      })),
    ],
    [adminTranslations, shellTranslations, translations],
  );

  const filteredItems = useMemo(() => {
    return resolvedItems.filter((item) => {
      if (item.section) {
        if (!canAccessAdminSection(permissions, item.section)) {
          return false;
        }
      } else if (
        (item.permission && !hasPermission(permissions, item.permission)) ||
        (item.permissions &&
          !item.permissions.every((permission) =>
            hasPermission(permissions, permission),
          ))
      ) {
        return false;
      }
      return fuzzyMatch(item, query);
    });
  }, [permissions, query, resolvedItems]);

  const safeIndex = Math.max(
    0,
    Math.min(selectedIndex, filteredItems.length - 1),
  );

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setSelectedIndex(0);
  }, []);

  const navigate = useCallback(
    (href: string) => {
      router.push(href);
      close();
    },
    [router, close],
  );

  useEffect(() => {
    if (open) {
      // Defer focus + index reset to the next frame to avoid
      // synchronous setState cascading from the open gate.
      requestAnimationFrame(() => {
        inputRef.current?.focus();
        setSelectedIndex(0);
      });
    }
  }, [open]);

  useEffect(() => {
    requestAnimationFrame(() => setSelectedIndex(0));
  }, [query, filteredItems.length]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const editableTarget = isEditableEventTarget(event.target);
      const richTextTarget = isRichTextTarget(event.target);
      const dialogOpen = hasOpenModal();

      if (isCommandPaletteShortcut(event)) {
        if (open) {
          event.preventDefault();
          close();
          return;
        }
        if (dialogOpen || richTextTarget) {
          return;
        }
        event.preventDefault();
        setOpen(true);
        return;
      }

      const hasNoModifiers = !event.metaKey && !event.ctrlKey && !event.altKey;
      const helpShortcutMatches =
        event.key === "?" &&
        hasNoModifiers &&
        !editableTarget &&
        !richTextTarget &&
        !event.repeat &&
        !event.isComposing &&
        !event.defaultPrevented;
      if (helpShortcutMatches && (open || !dialogOpen)) {
        event.preventDefault();
        if (open) {
          close();
        } else {
          setOpen(true);
        }
        return;
      }

      if (!open) return;

      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }

      if (event.key === "ArrowDown") {
        event.preventDefault();
        setSelectedIndex((prev) =>
          Math.min(prev + 1, Math.max(0, filteredItems.length - 1)),
        );
        return;
      }

      if (event.key === "ArrowUp") {
        event.preventDefault();
        setSelectedIndex((prev) => Math.max(prev - 1, 0));
        return;
      }

      if (event.key === "Enter") {
        event.preventDefault();
        if (filteredItems[safeIndex]) {
          navigate(filteredItems[safeIndex].href);
        }
        return;
      }

      // Trap Tab inside the dialog.
      if (event.key === "Tab") {
        event.preventDefault();
        if (event.shiftKey) {
          inputRef.current?.focus();
        } else if (filteredItems.length > 0) {
          const el = document.getElementById(
            `command-item-${safeIndex}`,
          ) as HTMLElement | null;
          el?.focus();
        }
        return;
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, close, navigate, filteredItems, safeIndex]);

  if (!open) return null;

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : close())}>
      <DialogContent
        aria-label={translations("label")}
        className="top-[15vh] max-w-lg translate-y-0 gap-0 p-0"
      >
        <DialogTitle className="sr-only">{translations("label")}</DialogTitle>
        <DialogDescription className="sr-only">
          {translations("searchPlaceholder")}
        </DialogDescription>
        <div className="border-b px-3 py-3">
          <Input
            ref={inputRef}
            type="text"
            placeholder={translations("searchPlaceholder")}
            aria-label={translations("searchPlaceholder")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="border-none shadow-none focus-visible:ring-0"
            role="combobox"
            aria-expanded="true"
            aria-controls="command-palette-list"
            aria-activedescendant={
              filteredItems[safeIndex] ? `command-item-${safeIndex}` : undefined
            }
            aria-autocomplete="list"
          />
        </div>
        <div
          id="command-palette-list"
          role="listbox"
          className="max-h-64 overflow-y-auto p-1"
        >
          {filteredItems.length === 0 ? (
            <p className="text-muted-foreground px-3 py-6 text-center text-sm">
              {translations("noResults")}
            </p>
          ) : (
            filteredItems.map((item, index) => (
              <button
                key={item.href}
                id={`command-item-${index}`}
                type="button"
                role="option"
                aria-selected={index === safeIndex}
                onClick={() => navigate(item.href)}
                className={`flex w-full items-center justify-between rounded-sm px-3 py-2 text-start text-sm ${index === safeIndex ? "bg-accent text-accent-foreground" : ""}`}
              >
                <div className="flex flex-col">
                  <span>{item.label}</span>
                  {item.subtitle ? (
                    <span className="text-muted-foreground text-xs">
                      {item.subtitle}
                    </span>
                  ) : null}
                </div>
              </button>
            ))
          )}
        </div>
        <div className="text-muted-foreground flex items-center justify-between border-t px-4 py-2 text-xs">
          <span>
            <kbd className="bg-muted rounded px-1.5 py-0.5 font-mono text-xs">
              ↑↓
            </kbd>{" "}
            {translations("navigate")} ·{" "}
            <kbd className="bg-muted rounded px-1.5 py-0.5 font-mono text-xs">
              ↵
            </kbd>{" "}
            {translations("open")} ·{" "}
            <kbd className="bg-muted rounded px-1.5 py-0.5 font-mono text-xs">
              esc
            </kbd>{" "}
            {translations("close")}
          </span>
          <span>
            <kbd className="bg-muted rounded px-1.5 py-0.5 font-mono text-xs">
              ⌘K
            </kbd>{" "}
            {translations("or")}{" "}
            <kbd className="bg-muted rounded px-1.5 py-0.5 font-mono text-xs">
              ?
            </kbd>
          </span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
