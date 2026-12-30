import { describe, expect, it } from "vitest";

import {
  getUploadExtension,
  MAX_UPLOAD_FILENAME_BYTES,
  normalizeUploadFileName,
} from "@/lib/upload-filename";

describe("upload filename normalization", () => {
  it("extracts extensions from the basename of original filenames", () => {
    expect(getUploadExtension("C:\\fakepath\\Report.PDF")).toBe("pdf");
    expect(getUploadExtension("archive.tar.xlsx")).toBe("xlsx");
    expect(getUploadExtension("evidence.pdf/../../escape")).toBe("");
    expect(getUploadExtension("no-extension")).toBe("");
    expect(getUploadExtension(".pdf")).toBe("");
    expect(getUploadExtension("trailing.")).toBe("");
  });

  it("strips paths, control characters, and bidi override characters", () => {
    expect(normalizeUploadFileName("C:\\fakepath\\report.pdf")).toBe(
      "report.pdf",
    );
    expect(normalizeUploadFileName("../../\u202e\u0001policy\u200f.pdf")).toBe(
      "policy.pdf",
    );
    expect(normalizeUploadFileName("  ..pdf")).toBe("file.pdf");
    expect(normalizeUploadFileName("\u202ereport\u0000.txt")).toBe(
      "report.txt",
    );
  });

  it("caps filenames at 255 UTF-8 bytes while preserving the extension", () => {
    const normalized = normalizeUploadFileName(`${"é".repeat(200)}.pdf`);
    const byteLength = new TextEncoder().encode(normalized).length;
    expect(byteLength).toBeLessThanOrEqual(MAX_UPLOAD_FILENAME_BYTES);
    expect(byteLength).toBeGreaterThan(MAX_UPLOAD_FILENAME_BYTES - 2);
    expect(normalized.endsWith(".pdf")).toBe(true);
    expect(normalized.length).toBeLessThan(200);
  });

  it("keeps ordinary names unchanged apart from extension case normalization", () => {
    expect(normalizeUploadFileName("  My Report 2026.PDF  ")).toBe(
      "My Report 2026.pdf",
    );
    expect(normalizeUploadFileName("notes.txt")).toBe("notes.txt");
  });
});
