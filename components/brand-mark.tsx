import { ShieldCheck } from "lucide-react";

import { cn } from "@/lib/utils";

type BrandMarkProps = {
  orgName: string;
  hasLogo: boolean;
  logoKey: string;
  className?: string;
};

export function BrandMark({
  orgName,
  hasLogo,
  logoKey,
  className,
}: BrandMarkProps) {
  return (
    <div className={cn("flex items-center gap-2", className)}>
      {hasLogo ? (
        <img
          src={`/api/brand/logo?v=${logoKey}`}
          alt=""
          aria-hidden="true"
          width={120}
          height={32}
          loading="lazy"
          className="h-8 w-auto max-w-[120px] rounded object-contain"
        />
      ) : (
        <ShieldCheck
          aria-hidden="true"
          className="text-primary size-5 shrink-0"
        />
      )}
      <span className="truncate font-semibold" dir="auto">
        {orgName}
      </span>
    </div>
  );
}
