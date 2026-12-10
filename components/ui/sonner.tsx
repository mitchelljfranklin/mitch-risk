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
        success: <CircleCheckIcon className="text-success-text size-5" />,
        info: <InfoIcon className="text-info-text size-5" />,
        warning: <TriangleAlertIcon className="text-warning-text size-5" />,
        error: <OctagonXIcon className="text-destructive-text size-5" />,
        loading: <Loader2Icon className="size-5 animate-spin" />,
      }}
      toastOptions={{
        classNames: {
          toast:
            "!rounded-xl !border !border-border/60 !shadow-xl !p-4 !gap-3 !min-w-72",
          title: "!text-sm !font-semibold",
          description: "!text-xs !text-muted-foreground",
          icon: "!size-5",
          success: "!border-success/30 !bg-success/5",
          error: "!border-destructive/30 !bg-destructive/5",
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
