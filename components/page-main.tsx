"use client";

import { usePathname } from "next/navigation";

import { type PageWidth, resolvePageWidth } from "@/lib/page-width";

const WIDTH_CLASSES: Record<PageWidth, string> = {
  constrained: "mx-auto w-full max-w-6xl",
  wide: "mx-auto w-full max-w-[96rem]",
  full: "",
};

export function PageMain({
  pageWidth,
  children,
}: {
  pageWidth: PageWidth;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const resolvedWidth = resolvePageWidth(pageWidth, pathname);

  return (
    <main
      id="main-content"
      className={`flex-1 p-6 ${WIDTH_CLASSES[resolvedWidth]}`}
    >
      {children}
    </main>
  );
}
