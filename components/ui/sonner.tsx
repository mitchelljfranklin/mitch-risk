"use client";

import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { useTheme } from "next-themes";
import { Toaster as Sonner, type ToasterProps } from "sonner";

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme();

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      position="bottom-right"
      duration={5000}
      className="toaster group"
      icons={{
        success: (
          <CircleCheckIcon
            aria-hidden="true"
            className="size-5 text-[var(--toast-success-icon)]"
          />
        ),
        info: <InfoIcon aria-hidden="true" className="text-info-text size-5" />,
        warning: (
          <TriangleAlertIcon
            aria-hidden="true"
            className="text-warning-text size-5"
          />
        ),
        error: (
          <OctagonXIcon
            aria-hidden="true"
            className="size-5 text-[var(--toast-error-icon)]"
          />
        ),
        loading: (
          <Loader2Icon aria-hidden="true" className="size-5 animate-spin" />
        ),
      }}
      toastOptions={{
        classNames: {
          toast:
            "!rounded-xl !border !border-border/60 !shadow-xl !p-4 !gap-3 !min-w-72",
          title: "!text-sm !font-semibold",
          description: "!text-xs !text-muted-foreground",
          icon: "!size-5",
          success:
            "!border-[var(--toast-success-bg)] !bg-[var(--toast-success-bg)] !text-[var(--toast-success-fg)]",
          error:
            "!border-[var(--toast-error-bg)] !bg-[var(--toast-error-bg)] !text-[var(--toast-error-fg)]",
          warning: "!border-warning/30 !bg-warning/5",
          info: "!border-info/30 !bg-info/5",
        },
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      {...props}
    />
  );
};

export { Toaster };
