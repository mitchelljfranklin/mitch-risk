import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const TIER_STYLES: Record<string, string> = {
  CRITICAL: "bg-[var(--rag-red)]/10 text-[var(--rag-red)]",
  HIGH: "bg-[var(--rag-amber)]/10 text-[var(--rag-amber)]",
  MEDIUM: "bg-[var(--rag-blue)]/10 text-[var(--rag-blue)]",
  LOW: "bg-muted text-muted-foreground",
};

type VendorTierBadgeProps = {
  tier: string;
  label: string;
};

export function VendorTierBadge({ tier, label }: VendorTierBadgeProps) {
  return (
    <Badge
      variant="secondary"
      className={cn(
        "text-xs",
        TIER_STYLES[tier] ?? "bg-muted text-muted-foreground",
      )}
    >
      {label}
    </Badge>
  );
}
