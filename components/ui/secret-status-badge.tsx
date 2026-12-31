import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type SecretStatusBadgeProps = {
  configured: boolean;
  configuredLabel: string;
  notConfiguredLabel: string;
  className?: string;
};

export function SecretStatusBadge({
  configured,
  configuredLabel,
  notConfiguredLabel,
  className,
}: SecretStatusBadgeProps) {
  return (
    <Badge
      className={cn(
        configured
          ? "bg-success/10 text-success-text"
          : "bg-muted text-muted-foreground",
        className,
      )}
    >
      {configured ? configuredLabel : notConfiguredLabel}
    </Badge>
  );
}
