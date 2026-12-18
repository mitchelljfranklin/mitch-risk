"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

type ControlCodePillsProps = {
  codes: string[];
};

export function ControlCodePills({ codes }: ControlCodePillsProps) {
  const translations = useTranslations("Common.controlCodes");
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? codes : codes.slice(0, 3);
  const hiddenCount = codes.length - 3;

  if (codes.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-1">
      {visible.map((code) => (
        <Badge
          key={code}
          variant="outline"
          dir="ltr"
          className="font-mono text-xs"
        >
          {code}
        </Badge>
      ))}
      {hiddenCount > 0 && !expanded ? (
        <Button
          type="button"
          variant="link"
          size="sm"
          aria-expanded={false}
          className="text-muted-foreground h-auto p-0 text-xs"
          onClick={() => setExpanded(true)}
        >
          {translations("showMore", { count: hiddenCount })}
        </Button>
      ) : null}
      {expanded && hiddenCount > 0 ? (
        <Button
          type="button"
          variant="link"
          size="sm"
          aria-expanded={true}
          className="text-muted-foreground h-auto p-0 text-xs"
          onClick={() => setExpanded(false)}
        >
          {translations("showLess")}
        </Button>
      ) : null}
    </div>
  );
}
