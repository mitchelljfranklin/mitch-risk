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
  const [emittedQueries, setEmittedQueries] = useState<string[]>([]);
  const [value, setValue] = useState(paramValue);
  if (paramValue !== previousParamValue) {
    setPreviousParamValue(paramValue);
    if (emittedQueries.includes(paramValue)) {
      setEmittedQueries((current) => {
        const index = current.indexOf(paramValue);
        if (index === -1) return current;
        return [...current.slice(0, index), ...current.slice(index + 1)];
      });
    } else {
      setValue(paramValue);
    }
  }

  useEffect(() => {
    const timeout = setTimeout(() => {
      if (value === paramValue) return;
      const params = new URLSearchParams();
      if (value) {
        params.set(paramName, value);
      }
      const queryString = params.toString();
      setEmittedQueries((current) => {
        if (current.includes(value)) return current;
        return [...current, value].slice(-8);
      });
      router.replace(queryString ? `${pathname}?${queryString}` : pathname);
    }, DEBOUNCE_MS);

    return () => clearTimeout(timeout);
  }, [value, paramValue, paramName, pathname, router]);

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
