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
  headingLevel?: 1 | 2;
  liveAlert?: boolean;
};

export function RouteError({
  title,
  description,
  retryLabel,
  error,
  reset,
  fullHeight = false,
  className,
  headingLevel = 1,
  liveAlert = true,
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

  const Heading = headingLevel === 2 ? "h2" : "h1";

  return (
    <div
      role={liveAlert ? "alert" : undefined}
      className={cn(
        "flex flex-col items-center justify-center gap-4 p-6 text-center",
        fullHeight ? "min-h-svh" : "min-h-[50vh]",
        className,
      )}
    >
      <Heading className="text-2xl font-semibold tracking-tight">
        {title}
      </Heading>
      <p className="text-muted-foreground max-w-md text-sm">{description}</p>
      <Button type="button" onClick={() => reset()}>
        <RotateCcw aria-hidden="true" className="size-4" />
        {retryLabel}
      </Button>
    </div>
  );
}
