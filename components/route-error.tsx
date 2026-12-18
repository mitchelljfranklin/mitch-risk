"use client";

import { useEffect } from "react";
import { RotateCcw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type RouteErrorProps = {
  title: string;
  description: string;
  retryLabel: string;
  error?: Error & { digest?: string };
  reset: () => void;
  fullHeight?: boolean;
  className?: string;
};

export function RouteError({
  title,
  description,
  retryLabel,
  error,
  reset,
  fullHeight = false,
  className,
}: RouteErrorProps) {
  useEffect(() => {
    if (!error) {
      return;
    }
    console.error(
      "Route error boundary caught:",
      error.message,
      error.digest ? `(digest: ${error.digest})` : "",
    );
  }, [error]);

  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center gap-4 p-6 text-center",
        fullHeight ? "min-h-svh" : "min-h-[50vh]",
        className,
      )}
    >
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="text-muted-foreground max-w-md text-sm">{description}</p>
      <Button type="button" onClick={() => reset()}>
        <RotateCcw aria-hidden="true" className="size-4" />
        {retryLabel}
      </Button>
    </div>
  );
}
