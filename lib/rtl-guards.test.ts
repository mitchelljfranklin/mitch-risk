import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

function readSource(path: string): string {
  return readFileSync(path, "utf8");
}

describe("RTL and label typography guards", () => {
  it("uses logical text alignment in dialogs and stepper triggers", () => {
    for (const path of [
      "components/ui/dialog.tsx",
      "components/ui/alert-dialog.tsx",
    ]) {
      const source = readSource(path);
      expect(source, path).toContain("sm:text-start");
      expect(source, path).not.toContain("sm:text-left");
    }
    const stepper = readSource("components/ui/stepper.tsx");
    expect(stepper).not.toMatch(/\btext-left\b/);
    expect(stepper).not.toMatch(/\b(?:left|right)-\[/);
    expect(stepper).toContain("after:origin-left");
    expect(stepper).toContain("rtl:after:origin-right");
  });

  it("uses logical sidebar and sheet positioning with active link semantics", () => {
    const sidebar = readSource("components/ui/sidebar.tsx");
    expect(sidebar).not.toContain("rtl:order-last");
    expect(sidebar).not.toContain("-right-4");
    expect(sidebar).not.toContain("left-0");
    expect(sidebar).toContain("start-0");
    expect(sidebar).toContain("border-e");
    expect(sidebar).toContain("end-3");
    expect(sidebar).toContain("end-1");
    expect(sidebar).toContain("-end-2");
    expect(sidebar).toContain("-start-2");
    expect(sidebar).toContain("rtl:in-data-[side=left]:cursor-e-resize!");
    expect(
      sidebar.match(/aria-current=\{isActive \? "page" : undefined\}/g),
    ).toHaveLength(2);

    const sheet = readSource("components/ui/sheet.tsx");
    expect(sheet).toContain("end-0");
    expect(sheet).toContain("start-0");
    expect(sheet).toContain("rounded-s-xl");
    expect(sheet).toContain("border-s");
    expect(sheet).not.toMatch(/\bright-0\b|\bleft-0\b/);
  });

  it("gives the English-only global error fallback an explicit language and direction", () => {
    const globalError = readSource("app/global-error.tsx");
    expect(globalError).toMatch(/<html\b[^>]*\blang="en"[^>]*\bdir="ltr"/);
  });

  it("disables label tracking in RTL and uses the subtext font in tables", () => {
    const styles = readSource("app/globals.css");
    expect(styles).toContain("--label-tracking: 0.07em;");
    expect(styles).toContain(':root[dir="rtl"]');
    expect(styles).toContain("--label-tracking: 0;");
    expect(styles).toContain("--tracking-label: var(--label-tracking);");
    expect(readSource("components/ui/table.tsx")).toContain("font-subtext");
  });
});
