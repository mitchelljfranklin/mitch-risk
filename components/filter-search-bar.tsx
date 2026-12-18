"use client";

import type { ReactNode } from "react";

import { FilterBar } from "@/components/filter-bar";
import { FilterField } from "@/components/filter-field";
import { SearchInput } from "@/components/search-input";

export function FilterSearchBar({
  id,
  label,
  placeholder,
  trailing,
  className,
}: {
  id: string;
  label: string;
  placeholder: string;
  trailing?: ReactNode;
  className?: string;
}) {
  return (
    <FilterBar
      className={className}
      onSubmit={(event) => event.preventDefault()}
      trailing={trailing}
    >
      <FilterField label={label} htmlFor={id}>
        <SearchInput id={id} placeholder={placeholder} />
      </FilterField>
    </FilterBar>
  );
}
