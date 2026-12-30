"use client";

import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import {
  ClipboardCheck,
  FileBadge,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";

import { EmptyState } from "@/components/empty-state";

type TimelineEvent = {
  id: string;
  type: "assessment" | "finding" | "certification";
  action: string;
  description: string;
  createdAt: Date;
  upcoming?: boolean;
  link?: string;
};

const ICONS: Record<TimelineEvent["type"], LucideIcon> = {
  assessment: ClipboardCheck,
  finding: FileBadge,
  certification: ShieldCheck,
};

const ICON_COLORS: Record<TimelineEvent["type"], string> = {
  assessment: "text-primary-text",
  finding: "text-destructive-text",
  certification: "text-success-text",
};

export function VendorTimeline({ events }: { events: TimelineEvent[] }) {
  const translations = useTranslations("Vendors.timeline");
  const dateFormatter = useFormatter();

  if (events.length === 0) {
    return <EmptyState compact icon="audit" title={translations("empty")} />;
  }

  return (
    <div className="relative flex flex-col gap-0">
      {events.map((event, index) => {
        const Icon = ICONS[event.type];

        return (
          <div key={event.id} className="relative flex gap-3 pb-4">
            {index < events.length - 1 ? (
              <div className="bg-border absolute start-3 top-6 h-full w-px" />
            ) : null}

            <div
              className={`relative z-10 mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border ${ICON_COLORS[event.type]} bg-background`}
            >
              <Icon aria-hidden="true" className="size-3" />
            </div>

            <div className="flex min-w-0 flex-col gap-0.5 pt-0.5">
              <span
                dir="auto"
                className="flex items-center gap-1.5 text-xs font-medium"
              >
                {event.action}
                {event.upcoming ? (
                  <span className="text-muted-foreground rounded border px-1 text-[10px] font-normal">
                    {translations("upcoming")}
                  </span>
                ) : null}
              </span>
              <span
                dir="auto"
                className="text-muted-foreground truncate text-xs"
              >
                {event.link ? (
                  <Link
                    href={event.link}
                    className="hover:text-primary-text underline-offset-4 hover:underline"
                  >
                    {event.description}
                  </Link>
                ) : (
                  event.description
                )}
              </span>
              <span className="text-muted-foreground text-xs">
                {dateFormatter.dateTime(event.createdAt, {
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                })}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
