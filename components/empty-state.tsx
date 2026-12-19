import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type EmptyStateProps = {
  icon:
    | "vendors"
    | "assessments"
    | "templates"
    | "frameworks"
    | "findings"
    | "audit"
    | "email"
    | "badges"
    | "documents"
    | "subprocessors"
    | "sections"
    | "users"
    | "roles"
    | "webhooks"
    | "keys"
    | "calendar";
  title: string;
  description?: string;
  action?: ReactNode;
  compact?: boolean;
};

const SIZE = {
  full: {
    wrapper: "flex flex-col items-center gap-3 py-12 text-center",
    iconTile: "rounded-xl bg-muted p-3",
    icon: "size-16",
    text: "text-sm",
    desc: "max-w-sm text-sm",
  },
  compact: {
    wrapper: "flex flex-col items-center gap-2 py-6 text-center",
    iconTile: "rounded-xl bg-muted p-2",
    icon: "size-10",
    text: "text-sm",
    desc: "max-w-xs text-xs",
  },
} as const;

const ICONS: Record<EmptyStateProps["icon"], React.ReactNode> = {
  vendors: (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <rect
        x="8"
        y="20"
        width="20"
        height="24"
        rx="3"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <rect
        x="36"
        y="12"
        width="20"
        height="32"
        rx="3"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <circle cx="18" cy="28" r="4" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="46" cy="22" r="4" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M18 38h-2M18 42h-2"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  ),
  assessments: (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <path
        d="M12 16h40M12 24h40M12 32h30M12 40h25"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <circle cx="48" cy="40" r="8" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M48 36v4h4"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ),
  templates: (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <rect
        x="10"
        y="8"
        width="44"
        height="48"
        rx="4"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="M18 20h28M18 28h28M18 36h20"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <circle cx="50" cy="44" r="2" fill="currentColor" />
      <circle cx="44" cy="44" r="2" fill="currentColor" />
    </svg>
  ),
  frameworks: (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <rect
        x="6"
        y="12"
        width="20"
        height="14"
        rx="3"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <rect
        x="38"
        y="12"
        width="20"
        height="14"
        rx="3"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <rect
        x="6"
        y="38"
        width="20"
        height="14"
        rx="3"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <rect
        x="38"
        y="38"
        width="20"
        height="14"
        rx="3"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="M22 19h16M22 45h16M16 26v12M48 26v12"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  ),
  findings: (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <path
        d="M32 12v28M32 48v3"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <circle cx="32" cy="15" r="3" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M20 28l12 12 12-12"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="32" cy="51" r="1.5" fill="currentColor" />
    </svg>
  ),
  audit: (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <circle cx="32" cy="32" r="22" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M32 18v14l10 6"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ),
  email: (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <rect
        x="8"
        y="16"
        width="48"
        height="32"
        rx="4"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="M8 20l24 16 24-16"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ),
  badges: (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <circle cx="32" cy="26" r="14" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M25 39l-3 15 10-5 10 5-3-15"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M27 26l4 4 7-8"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ),
  documents: (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <path
        d="M18 8h20l10 10v38H18z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M38 8v10h10M25 30h16M25 38h16M25 46h10"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ),
  subprocessors: (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <rect
        x="12"
        y="24"
        width="40"
        height="30"
        rx="3"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="M24 24V14a4 4 0 014-4h8a4 4 0 014 4v10M22 36h20M22 44h20"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  ),
  sections: (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <rect
        x="10"
        y="12"
        width="44"
        height="12"
        rx="3"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <rect
        x="10"
        y="30"
        width="44"
        height="10"
        rx="3"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <rect
        x="10"
        y="46"
        width="28"
        height="10"
        rx="3"
        stroke="currentColor"
        strokeWidth="1.5"
      />
    </svg>
  ),
  users: (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <circle cx="24" cy="22" r="8" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M10 48c0-8 6-14 14-14s14 6 14 14"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <circle cx="44" cy="25" r="6" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M42 40c7 0 12 4 12 10"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  ),
  roles: (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <path
        d="M32 8l18 7v14c0 12-7 21-18 27-11-6-18-15-18-27V15z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M26 32l4 4 9-10"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ),
  webhooks: (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <circle cx="18" cy="42" r="8" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="46" cy="42" r="8" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="32" cy="18" r="8" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M27 25l-6 11M37 25l6 11M26 42h16"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  ),
  keys: (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <circle cx="22" cy="26" r="10" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M29 33l22 22M42 46l6-6M48 52l6-6"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ),
  calendar: (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <rect
        x="10"
        y="14"
        width="44"
        height="40"
        rx="4"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="M10 24h44M22 10v8M42 10v8"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M22 34h6M36 34h6M22 42h6M36 42h6"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  ),
};

export function EmptyState({
  icon,
  title,
  description,
  action,
  compact = false,
}: EmptyStateProps) {
  const styles = compact ? SIZE.compact : SIZE.full;
  return (
    <div className={styles.wrapper}>
      <div
        className={cn(
          "text-muted-foreground grid place-items-center",
          styles.iconTile,
        )}
      >
        <div className={cn(styles.icon, "[&>svg]:size-full")}>
          {ICONS[icon]}
        </div>
      </div>
      <p className={`font-medium ${styles.text}`}>{title}</p>
      {description ? (
        <p className={`text-muted-foreground ${styles.desc}`}>{description}</p>
      ) : null}
      {action ? (
        <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
          {action}
        </div>
      ) : null}
    </div>
  );
}
