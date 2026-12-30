import fs from "node:fs";
import { createElement } from "react";

import { Document, Page } from "@react-pdf/renderer";
import { describe, expect, it } from "vitest";

import {
  complianceTextColor,
  getCurrentPdfDirection,
  PdfText,
  percentOf,
  relativeDueColor,
  relativeDueLabel,
  renderPdfToBuffer,
  ReportTable,
  reportDocumentMetadata,
  reportStyles,
  resolvePdfTextStyle,
  resolvePdfViewStyle,
  scoreColor,
  severityTextColor,
  translateStatus,
  translateTier,
} from "@/lib/pdf/report-kit";
import { ASSESSMENT_STATUS_PDF_COLORS, PDF_COLORS } from "@/lib/pdf/theme";

const translations = Object.assign(
  (key: string, values?: Record<string, string | number>) =>
    values ? `${key}:${JSON.stringify(values)}` : key,
  { has: () => false },
);

describe("report kit helpers", () => {
  it("computes score colours from exact thresholds", () => {
    const thresholds = { green: 0.85, amber: 0.6 };
    expect(scoreColor(null, thresholds)).toBe(PDF_COLORS.muted);
    expect(scoreColor(0.85, thresholds)).toBe(PDF_COLORS.ragGreenText);
    expect(scoreColor(0.849, thresholds)).toBe(PDF_COLORS.ragAmberText);
    expect(scoreColor(0.6, thresholds)).toBe(PDF_COLORS.ragAmberText);
    expect(scoreColor(0.599, thresholds)).toBe(PDF_COLORS.ragRedText);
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

  it("uses contrast-safe text tokens for score, severity and compliance labels", () => {
    expect(scoreColor(0.9, { green: 0.85, amber: 0.6 })).toBe(
      PDF_COLORS.ragGreenText,
    );
    expect(severityTextColor("HIGH")).toBe(PDF_COLORS.ragAmberText);
    expect(complianceTextColor(false)).toBe(PDF_COLORS.ragRedText);
    expect(ASSESSMENT_STATUS_PDF_COLORS.DRAFT).toBe(PDF_COLORS.muted);
  });

  it("keeps fixed PDF tokens aligned with the app CSS tokens", () => {
    const css = fs.readFileSync("app/globals.css", "utf8");
    const expected: [string, string][] = [
      ["--primary", PDF_COLORS.primary],
      ["--primary-text", PDF_COLORS.primaryText],
      ["--success-text", PDF_COLORS.successText],
      ["--warning-text", PDF_COLORS.warningText],
      ["--info-text", PDF_COLORS.infoText],
      ["--destructive-text", PDF_COLORS.destructiveText],
      ["--rag-green", PDF_COLORS.ragGreen],
      ["--rag-amber", PDF_COLORS.ragAmber],
      ["--rag-blue", PDF_COLORS.ragBlue],
      ["--rag-red", PDF_COLORS.ragRed],
      ["--rag-unscored", PDF_COLORS.ragUnscored],
      ["--rag-green-text", PDF_COLORS.ragGreenText],
      ["--rag-amber-text", PDF_COLORS.ragAmberText],
      ["--rag-blue-text", PDF_COLORS.ragBlueText],
      ["--rag-red-text", PDF_COLORS.ragRedText],
    ];
    for (const [token, value] of expected) {
      expect(css).toContain(`${token}: ${value};`);
    }
  });

  it("applies RTL direction to text and mirrors row layouts", () => {
    expect(resolvePdfTextStyle({ fontSize: 9 }, "ltr")).toEqual({
      fontSize: 9,
    });
    expect(
      resolvePdfTextStyle([{ fontSize: 9 }, { textAlign: "left" }], "rtl"),
    ).toEqual([
      [{ fontSize: 9 }, { textAlign: "left" }],
      { direction: "rtl", textAlign: "right" },
    ]);
    expect(
      resolvePdfViewStyle(
        [{ flexDirection: "column" }, { flexDirection: "row" }],
        "rtl",
      ),
    ).toEqual([
      [{ flexDirection: "column" }, { flexDirection: "row" }],
      { direction: "rtl", flexDirection: "row-reverse" },
    ]);
    expect(resolvePdfViewStyle({ flexDirection: "column" }, "rtl")).toEqual([
      { flexDirection: "column" },
      { direction: "rtl" },
    ]);
  });

  it("propagates RTL direction through the PDF renderer without React context", async () => {
    let seenDirection = "ltr";
    function DirectionProbe() {
      seenDirection = getCurrentPdfDirection();
      return createElement(PdfText, null, "Probe");
    }

    const buffer = await renderPdfToBuffer(
      createElement(
        Document,
        null,
        createElement(Page, null, createElement(DirectionProbe)),
      ),
      "rtl",
    );

    expect(buffer.subarray(0, 4).toString()).toBe("%PDF");
    expect(seenDirection).toBe("rtl");
    expect(getCurrentPdfDirection()).toBe("ltr");
  });

  it("lets long table cells flow across pages instead of clipping the row", async () => {
    const longAnswer = Array.from(
      { length: 350 },
      (_, index) => `Line ${index}: ${"long answer text ".repeat(10)}`,
    ).join("\n");
    const buffer = await renderPdfToBuffer(
      createElement(
        Document,
        null,
        createElement(
          Page,
          { size: "A4", style: reportStyles.page },
          createElement(ReportTable<{ answer: string }>, {
            columns: [
              {
                key: "answer",
                header: "Answer",
                width: "100%",
                render: (row) =>
                  createElement(
                    PdfText,
                    { style: reportStyles.tableText },
                    row.answer,
                  ),
              },
            ],
            rows: [{ answer: longAnswer }],
            getRowKey: () => "row-1",
            emptyText: "None",
          }),
        ),
      ),
      "ltr",
    );

    const pageCount = (
      buffer.toString("latin1").match(/\/Type\s*\/Page\b/g) ?? []
    ).length;
    expect(pageCount).toBeGreaterThan(1);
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
