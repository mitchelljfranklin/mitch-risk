"use client";

import { useState } from "react";

import { RouteError } from "@/components/route-error";

export function StyleGuideErrorSample() {
  const [retryCount, setRetryCount] = useState(0);

  return (
    <div className="border-border/60 rounded-lg border p-4">
      <RouteError
        title="Example route error"
        description={
          retryCount > 0
            ? "Retry clicked — the retry action is wired."
            : "This is the shared route error state with a consistent retry action."
        }
        retryLabel="Try again"
        reset={() => setRetryCount((count) => count + 1)}
        className="min-h-0 p-0"
        headingLevel={2}
        liveAlert={false}
      />
    </div>
  );
}
