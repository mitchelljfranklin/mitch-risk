import type { ComponentProps } from "react";
import NextLink from "next/link";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

export const linkVariants = cva(
  "rounded-sm underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
  {
    variants: {
      variant: {
        default: "text-primary-text hover:underline",
        muted: "text-muted-foreground hover:text-foreground transition-colors",
        unstyled: "",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

type LinkProps = ComponentProps<typeof NextLink> &
  VariantProps<typeof linkVariants>;

export function Link({ className, variant, ...props }: LinkProps) {
  return (
    <NextLink className={cn(linkVariants({ variant }), className)} {...props} />
  );
}
