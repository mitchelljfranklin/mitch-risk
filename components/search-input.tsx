"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type SearchInputProps = {
  id?: string;
  placeholder?: string;
  paramName?: string;
  className?: string;
};

const DEBOUNCE_MS = 250;

export function SearchInput({
  id,
  placeholder,
  paramName = "q",
  className,
}: SearchInputProps) {
  const router = useRouter();
  const translations = useTranslations("Common.search");
  const resolvedPlaceholder = placeholder ?? translations("placeholder");
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const paramValue = searchParams.get(paramName) ?? "";
  const [previousParamValue, setPreviousParamValue] = useState(paramValue);
  const [value, setValue] = useState(paramValue);
  if (paramValue !== previousParamValue) {
    setPreviousParamValue(paramValue);
    setValue(paramValue);
  }

  useEffect(() => {
    const timeout = setTimeout(() => {
      const params = new URLSearchParams();
      if (value) {
        params.set(paramName, value);
      }
      const queryString = params.toString();
      router.replace(queryString ? `${pathname}?${queryString}` : pathname);
    }, DEBOUNCE_MS);

    return () => clearTimeout(timeout);
  }, [value, paramName, pathname, router]);

  return (
    <Input
      id={id}
      type="search"
      aria-label={id ? undefined : resolvedPlaceholder}
      placeholder={resolvedPlaceholder}
      value={value}
      onChange={(event) => setValue(event.target.value)}
      className={cn("max-w-sm", className)}
    />
  );
}
