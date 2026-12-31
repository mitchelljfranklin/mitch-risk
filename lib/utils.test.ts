import { describe, expect, it } from "vitest";

import {
  csvEscape,
  EMPTY_VALUE,
  formatDateUtc,
  formatPercent,
  formatResponseValue,
  getField,
  isValidIsoDateString,
  ragIndicatorClass,
  ragProgressClass,
  ragTextClass,
  ragTintClass,
} from "@/lib/utils";

describe("formatPercent", () => {
  it("formats a ratio as a whole percentage", () => {
    expect(formatPercent(0.732)).toBe("73%");
  });

  it("supports fraction digits", () => {
    expect(formatPercent(0.5, 1)).toBe("50.0%");
  });

  it("clamps values to the 0-1 range", () => {
    expect(formatPercent(1.5)).toBe("100%");
    expect(formatPercent(-0.2)).toBe("0%");
  });
});

describe("csvEscape", () => {
  it("wraps values containing commas, quotes or newlines", () => {
    expect(csvEscape("plain")).toBe('"plain"');
    expect(csvEscape("a,b")).toBe('"a,b"');
    expect(csvEscape('say "hi"')).toBe('"say ""hi"""');
    expect(csvEscape("line1\nline2")).toBe('"line1\nline2"');
  });

  it("escapes numbers and nulls safely", () => {
    expect(csvEscape(42)).toBe('"42"');
    expect(csvEscape(null)).toBe('""');
    expect(csvEscape(undefined)).toBe('""');
  });

  it("keeps embedded quotes closed correctly for parsers", () => {
    // RFC 4180: a quote inside a quoted field must be doubled.
    const cell = 'He said "no"';
    const escaped = csvEscape(cell);
    expect(escaped).toBe('"He said ""no"""');
  });

  it("neutralises spreadsheet formula prefixes in string cells", () => {
    expect(csvEscape("=1+1")).toBe('"\'=1+1"');
    expect(csvEscape("+1+1")).toBe('"\'+1+1"');
    expect(csvEscape("-1+1")).toBe('"\'-1+1"');
    expect(csvEscape("@SUM(1+1)")).toBe('"\'@SUM(1+1)"');
    expect(csvEscape("\t=1+1")).toBe('"\'\t=1+1"');
    expect(csvEscape("\r=1+1")).toBe('"\'\r=1+1"');
  });

  it("does not quote plain text or numeric values as formulas", () => {
    expect(csvEscape("plain")).toBe('"plain"');
    expect(csvEscape(-1)).toBe('"-1"');
    expect(csvEscape(42)).toBe('"42"');
  });
});

describe("formatResponseValue", () => {
  it("renders empties as an em dash", () => {
    expect(EMPTY_VALUE).toBe("—");
    expect(formatResponseValue(null)).toBe(EMPTY_VALUE);
    expect(formatResponseValue(undefined)).toBe(EMPTY_VALUE);
    expect(formatResponseValue("")).toBe(EMPTY_VALUE);
  });

  it("joins arrays and stringifies the rest", () => {
    expect(formatResponseValue(["AWS", "GCP"])).toBe("AWS, GCP");
    expect(formatResponseValue(true)).toBe("true");
    expect(formatResponseValue(0)).toBe("0");
  });

  it("stringifies objects via their toString form rather than crashing", () => {
    expect(formatResponseValue({ a: 1 })).toBe("[object Object]");
  });
});

describe("getField", () => {
  it("returns strings from form data", () => {
    const formData = new FormData();
    formData.set("name", "Acme");
    expect(getField(formData, "name")).toBe("Acme");
  });

  it("returns empty string for missing keys and non-string entries", () => {
    const formData = new FormData();
    formData.append("file", new Blob(["x"]), "x.txt");
    expect(getField(formData, "missing")).toBe("");
    expect(getField(formData, "file")).toBe("");
  });

  it("tolerates malformed or missing form data", () => {
    expect(getField(undefined, "name")).toBe("");
    expect(getField(null, "name")).toBe("");
    expect(getField({} as FormData, "name")).toBe("");
  });
});

describe("isValidIsoDateString", () => {
  it("accepts real calendar dates", () => {
    expect(isValidIsoDateString("2026-02-28")).toBe(true);
    expect(isValidIsoDateString("2024-02-29")).toBe(true); // leap year
  });

  it("rejects rollovers and junk the Date parser would normalise", () => {
    expect(isValidIsoDateString("2026-02-31")).toBe(false);
    expect(isValidIsoDateString("2026-13-01")).toBe(false);
    expect(isValidIsoDateString("not-a-date")).toBe(false);
    expect(isValidIsoDateString("")).toBe(false);
    expect(isValidIsoDateString("2026-1-2")).toBe(false);
  });
});

describe("formatDateUtc", () => {
  it("locks date-only instants to the UTC calendar", () => {
    expect(formatDateUtc(new Date("2026-09-08T00:00:00Z"))).toBe(
      "08 Sept 2026",
    );
  });
});

describe("RAG score classes", () => {
  it("maps score bands to text and indicator tokens", () => {
    expect(ragTextClass(0.9)).toBe("text-[var(--rag-green-text)]");
    expect(ragIndicatorClass(0.9)).toBe("text-[var(--rag-green)]");
    expect(ragTextClass(0.85)).toBe("text-[var(--rag-green-text)]");
    expect(ragIndicatorClass(0.85)).toBe("text-[var(--rag-green)]");
    expect(ragTextClass(0.74)).toBe("text-[var(--rag-amber-text)]");
    expect(ragIndicatorClass(0.74)).toBe("text-[var(--rag-amber)]");
    expect(ragTextClass(0.6)).toBe("text-[var(--rag-amber-text)]");
    expect(ragIndicatorClass(0.6)).toBe("text-[var(--rag-amber)]");
    expect(ragTextClass(0.22)).toBe("text-[var(--rag-red-text)]");
    expect(ragIndicatorClass(0.22)).toBe("text-[var(--rag-red)]");
  });

  it("maps score bands to tinted badge tokens", () => {
    expect(ragTintClass(0.9)).toBe(
      "bg-[var(--rag-green)]/10 text-[var(--rag-green-text)]",
    );
    expect(ragTintClass(0.74)).toBe(
      "bg-[var(--rag-amber)]/10 text-[var(--rag-amber-text)]",
    );
    expect(ragTintClass(0.22)).toBe(
      "bg-[var(--rag-red)]/10 text-[var(--rag-red-text)]",
    );
  });

  it("uses muted tokens for unscored and non-finite values", () => {
    expect(ragTextClass(null)).toBe("text-muted-foreground");
    expect(ragIndicatorClass(undefined)).toBe("text-muted-foreground");
    expect(ragProgressClass(null)).toBe("bg-muted");
    expect(ragTintClass(null)).toBe("bg-muted text-muted-foreground");
    expect(ragTintClass(Number.NaN)).toBe("bg-muted text-muted-foreground");
    expect(ragTextClass(Number.NaN)).toBe("text-muted-foreground");
    expect(ragIndicatorClass(Number.POSITIVE_INFINITY)).toBe(
      "text-muted-foreground",
    );
  });

  it("honours configured thresholds", () => {
    const thresholds = { green: 0.9, amber: 0.75 };
    expect(ragTextClass(0.8, thresholds)).toBe("text-[var(--rag-amber-text)]");
    expect(ragIndicatorClass(0.8, thresholds)).toBe("text-[var(--rag-amber)]");
    expect(ragProgressClass(0.8, thresholds)).toBe("bg-[var(--rag-amber)]");
    expect(ragProgressClass(0.95, thresholds)).toBe("bg-[var(--rag-green)]");
    expect(ragProgressClass(0.5, thresholds)).toBe("bg-[var(--rag-red)]");
    expect(ragTintClass(0.8, thresholds)).toBe(
      "bg-[var(--rag-amber)]/10 text-[var(--rag-amber-text)]",
    );
  });
});
