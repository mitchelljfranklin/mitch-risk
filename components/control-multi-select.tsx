"use client";

import { useId, useMemo, useState } from "react";
import { useTranslations } from "next-intl";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  applyGroupToggle,
  groupSelectionState,
  unrenderedSelectedControlIds,
} from "@/lib/control-selection";

type ControlOption = {
  id: string;
  code: string;
  title: string;
  frameworkName: string;
};

type ControlMultiSelectProps = {
  controls: ControlOption[];
  selectedIds: string[];
  onDirty?: () => void;
};

export function ControlMultiSelect({
  controls,
  selectedIds,
  onDirty,
}: ControlMultiSelectProps) {
  const translations = useTranslations("Templates.controls");
  const idPrefix = useId();
  const [filter, setFilter] = useState("");
  const [frameworkFilter, setFrameworkFilter] = useState("");
  const [selected, setSelected] = useState(() => new Set(selectedIds));

  const normalizedFilter = filter.trim().toLowerCase();

  const frameworks = useMemo(
    () => [...new Set(controls.map((control) => control.frameworkName))].sort(),
    [controls],
  );

  const frameworkControlIds = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const control of controls) {
      const controlIds = map.get(control.frameworkName) ?? [];
      controlIds.push(control.id);
      map.set(control.frameworkName, controlIds);
    }
    return map;
  }, [controls]);

  function toggle(id: string, checked: boolean | "indeterminate") {
    onDirty?.();
    setSelected((current) => {
      const next = new Set(current);
      if (checked === true) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
  }

  function toggleFramework(frameworkName: string, select: boolean) {
    onDirty?.();
    const groupIds = frameworkControlIds.get(frameworkName) ?? [];
    setSelected((current) => applyGroupToggle(current, groupIds, select));
  }

  const grouped = useMemo(() => {
    const map = new Map<string, ControlOption[]>();
    for (const control of controls) {
      if (frameworkFilter && control.frameworkName !== frameworkFilter) {
        continue;
      }
      if (
        normalizedFilter &&
        !control.code.toLowerCase().includes(normalizedFilter) &&
        !control.title.toLowerCase().includes(normalizedFilter)
      ) {
        continue;
      }
      const groupedControls = map.get(control.frameworkName) ?? [];
      groupedControls.push(control);
      map.set(control.frameworkName, groupedControls);
    }
    return [...map.entries()];
  }, [controls, frameworkFilter, normalizedFilter]);

  const renderedIds = useMemo(
    () =>
      new Set(
        grouped.flatMap(([, groupedControls]) =>
          groupedControls.map((control) => control.id),
        ),
      ),
    [grouped],
  );
  const hiddenSelectedIds = unrenderedSelectedControlIds(selected, renderedIds);

  const groupLabelId = `${idPrefix}-label`;
  const hintId = `${idPrefix}-hint`;

  return (
    <div
      className="grid gap-2"
      role="group"
      aria-labelledby={groupLabelId}
      aria-describedby={hintId}
    >
      <div className="flex items-center justify-between">
        <span id={groupLabelId} className="text-sm leading-none font-medium">
          {translations("mappedControls")}
        </span>
        <span className="text-muted-foreground text-xs">
          {translations("selectedCount", { count: selected.size })}
        </span>
      </div>
      <p id={hintId} className="text-muted-foreground text-xs">
        {translations("hint")}
      </p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Select
          value={frameworkFilter || ""}
          onValueChange={(value) => setFrameworkFilter(value)}
        >
          <SelectTrigger
            aria-label={translations("allFrameworks")}
            className="w-full text-xs sm:w-48"
          >
            <SelectValue placeholder={translations("allFrameworks")} />
          </SelectTrigger>
          <SelectContent>
            {frameworks.map((name) => (
              <SelectItem key={name} value={name}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input
          aria-label={translations("filterPlaceholder")}
          placeholder={translations("filterPlaceholder")}
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          className="flex-1"
        />
      </div>
      <div className="max-h-64 overflow-y-auto rounded-md border p-2">
        {grouped.length === 0 ? (
          <p className="text-muted-foreground p-2 text-sm">
            {translations("noMatch")}
          </p>
        ) : (
          grouped.map(([frameworkName, frameworkControls], groupIndex) => {
            const groupIds = frameworkControlIds.get(frameworkName) ?? [];
            const state = groupSelectionState(selected, groupIds);
            const selectedInGroup = groupIds.filter((id) =>
              selected.has(id),
            ).length;
            const groupId = `${idPrefix}-framework-${groupIndex}`;
            return (
              <div key={frameworkName} className="mb-2">
                <div className="flex items-center gap-2 px-1 py-1 text-xs font-medium">
                  <Checkbox
                    id={groupId}
                    checked={
                      state === "all"
                        ? true
                        : state === "some"
                          ? "indeterminate"
                          : false
                    }
                    onCheckedChange={(checked) =>
                      toggleFramework(frameworkName, checked === true)
                    }
                  />
                  <Label
                    htmlFor={groupId}
                    className="flex flex-1 items-center gap-2 font-medium"
                  >
                    <span className="break-words">{frameworkName}</span>
                    <span className="text-muted-foreground font-normal">
                      {selectedInGroup} / {groupIds.length}
                    </span>
                  </Label>
                </div>
                {frameworkControls.map((control) => {
                  const controlId = `${idPrefix}-control-${control.id}`;
                  return (
                    <div
                      key={control.id}
                      className="hover:bg-accent/40 flex items-center gap-2 rounded px-1 py-1 text-sm"
                    >
                      <Checkbox
                        id={controlId}
                        name="controlIds"
                        value={control.id}
                        checked={selected.has(control.id)}
                        onCheckedChange={(checked) =>
                          toggle(control.id, checked)
                        }
                      />
                      <Label
                        htmlFor={controlId}
                        className="flex min-w-0 flex-1 items-center gap-2 font-normal"
                      >
                        <span dir="ltr" className="font-mono text-xs">
                          {control.code}
                        </span>
                        <span dir="auto" className="truncate">
                          {control.title}
                        </span>
                      </Label>
                    </div>
                  );
                })}
              </div>
            );
          })
        )}
      </div>
      {hiddenSelectedIds.map((id) => (
        <input key={id} type="hidden" name="controlIds" value={id} />
      ))}
    </div>
  );
}
