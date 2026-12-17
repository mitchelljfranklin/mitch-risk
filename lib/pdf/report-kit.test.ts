import { describe, expect, it } from "vitest";

import {
  percentOf,
  relativeDueColor,
  relativeDueLabel,
  reportDocumentMetadata,
  scoreColor,
  translateStatus,
  translateTier,
} from "@/lib/pdf/report-kit";
import { PDF_COLORS } from "@/lib/pdf/theme";

const translations = Object.assign(
  (key: string, values?: Record<string, string | number>) =>
    values ? `${key}:${JSON.stringify(values)}` : key,
  { has: () => false },
);

describe("report kit helpers", () => {
  it("computes score colours from exact thresholds", () => {
    const thresholds = { green: 0.85, amber: 0.6 };
    expect(scoreColor(null, thresholds)).toBe(PDF_COLORS.muted);
    expect(scoreColor(0.85, thresholds)).toBe(PDF_COLORS.ragGreen);
    expect(scoreColor(0.849, thresholds)).toBe(PDF_COLORS.ragAmber);
    expect(scoreColor(0.6, thresholds)).toBe(PDF_COLORS.ragAmber);
    expect(scoreColor(0.599, thresholds)).toBe(PDF_COLORS.ragRed);
  });

  it("computes percentages safely", () => {
    expect(percentOf(1, 3)).toBe(33);
    expect(percentOf(2, 0)).toBe(0);
  });

  it("formats relative due labels and colours", () => {
    expect(relativeDueLabel(-2, translations)).toContain(
      "portfolio.daysOverdue",
    );
    expect(relativeDueLabel(0, translations)).toBe("portfolio.today");
    expect(relativeDueLabel(4, translations)).toContain("portfolio.inDays");
    expect(relativeDueColor(-1)).toBe(PDF_COLORS.destructiveText);
    expect(relativeDueColor(0)).toBe(PDF_COLORS.warningText);
    expect(relativeDueColor(1)).toBe(PDF_COLORS.muted);
  });

  it("falls back to raw tier/status labels", () => {
    expect(translateTier(translations, "HIGH")).toBe("HIGH");
    expect(translateTier(translations, null)).toBe("common.none");
    expect(translateStatus(translations, "SENT")).toBe("SENT");
  });

  it("brands PDF metadata with the organization name", () => {
    expect(
      reportDocumentMetadata({
        organizationName: "Acme Risk",
        title: "Portfolio risk report",
      }),
    ).toEqual({
      title: "Acme Risk — Portfolio risk report",
      author: "Acme Risk",
      subject: "Portfolio risk report",
      creator: "Acme Risk",
      producer: "Acme Risk",
    });
  });
});
