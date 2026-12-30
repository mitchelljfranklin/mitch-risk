import { describe, expect, it } from "vitest";

import {
  isDangerousUploadMime,
  mimeTypeForExtension,
  validateMagicBytes,
} from "@/lib/upload-validation";

const FAKE_PDF = Buffer.from("%PDF-1.4\ntrailer");
const FAKE_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00,
]);
const FAKE_JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const FAKE_GIF = Buffer.from("GIF89a\x00\x00");
const FAKE_DOCX = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
const FAKE_WEBP = Buffer.from([
  0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);

describe("validateMagicBytes", () => {
  it("accepts a valid PDF", () => {
    expect(validateMagicBytes("pdf", FAKE_PDF)).toBe(true);
  });

  it("accepts a valid PNG", () => {
    expect(validateMagicBytes("png", FAKE_PNG)).toBe(true);
  });

  it("accepts a valid JPEG", () => {
    expect(validateMagicBytes("jpg", FAKE_JPG)).toBe(true);
    expect(validateMagicBytes("jpeg", FAKE_JPG)).toBe(true);
  });

  it("accepts a valid GIF", () => {
    expect(validateMagicBytes("gif", FAKE_GIF)).toBe(true);
  });

  it("accepts a valid DOCX (ZIP-based format)", () => {
    expect(validateMagicBytes("docx", FAKE_DOCX)).toBe(true);
  });

  it("accepts a valid XLSX (ZIP-based format)", () => {
    expect(validateMagicBytes("xlsx", FAKE_DOCX)).toBe(true);
  });

  it("accepts a valid WebP", () => {
    expect(validateMagicBytes("webp", FAKE_WEBP)).toBe(true);
  });

  it("rejects a PDF renamed as PNG", () => {
    expect(validateMagicBytes("png", FAKE_PDF)).toBe(false);
  });

  it("rejects a PNG renamed as PDF", () => {
    expect(validateMagicBytes("pdf", FAKE_PNG)).toBe(false);
  });

  it("rejects a JPEG renamed as DOCX", () => {
    expect(validateMagicBytes("docx", FAKE_JPG)).toBe(false);
  });

  it("rejects an HTML file renamed as PDF", () => {
    const htmlAsPdf = Buffer.from("<html><body>malicious</body></html>");
    expect(validateMagicBytes("pdf", htmlAsPdf)).toBe(false);
  });

  it("rejects a WebP file with correct RIFF but wrong subtype", () => {
    const badWebp = Buffer.from([
      0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00, 0x58, 0x58, 0x58, 0x58,
    ]);
    expect(validateMagicBytes("webp", badWebp)).toBe(false);
  });

  it("rejects a file too short for its expected signature", () => {
    expect(validateMagicBytes("png", Buffer.from([0x89]))).toBe(false);
    expect(validateMagicBytes("pdf", Buffer.from([0x25]))).toBe(false);
  });

  it("validates ZIP-based documents and plain-text formats", () => {
    const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
    const emptyZip = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
    expect(validateMagicBytes("zip", zip)).toBe(true);
    expect(validateMagicBytes("pptx", zip)).toBe(true);
    expect(validateMagicBytes("zip", emptyZip)).toBe(true);
    expect(validateMagicBytes("txt", Buffer.from("hello world"))).toBe(true);
    expect(validateMagicBytes("csv", Buffer.from("a,b,c\n1,2,3"))).toBe(true);
    expect(validateMagicBytes("txt", Buffer.from([0x00, 0x01, 0x02]))).toBe(
      false,
    );
    expect(validateMagicBytes("csv", Buffer.from([0xff, 0xfe, 0x00]))).toBe(
      false,
    );
  });

  it("accepts valid Windows-1252 and UTF-16 text files", () => {
    const cp1252Csv = Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x2c, 0x31]);
    expect(validateMagicBytes("csv", cp1252Csv)).toBe(true);
    const cp1252Quotes = Buffer.from([
      0x93, 0x70, 0x6f, 0x6c, 0x69, 0x63, 0x79, 0x94,
    ]);
    expect(validateMagicBytes("txt", cp1252Quotes)).toBe(true);

    const utf16Le = Buffer.concat([
      Buffer.from([0xff, 0xfe]),
      Buffer.from("name,score\ncafé,1", "utf16le"),
    ]);
    expect(validateMagicBytes("csv", utf16Le)).toBe(true);

    const utf16Be = Buffer.from([
      0xfe, 0xff, 0x00, 0x68, 0x00, 0x65, 0x00, 0x6c, 0x00, 0x6c, 0x00, 0x6f,
    ]);
    expect(validateMagicBytes("txt", utf16Be)).toBe(true);
  });

  it("rejects text encodings with embedded controls or undefined bytes", () => {
    const utf16WithNull = Buffer.concat([
      Buffer.from([0xff, 0xfe]),
      Buffer.from("a\u0000b", "utf16le"),
    ]);
    expect(validateMagicBytes("txt", utf16WithNull)).toBe(false);
    expect(validateMagicBytes("txt", Buffer.from([0xff, 0xfe]))).toBe(false);
    expect(validateMagicBytes("txt", Buffer.from([0xc2, 0x80]))).toBe(false);
    expect(validateMagicBytes("txt", Buffer.from([0x81]))).toBe(false);
  });

  it("rejects unknown extensions instead of passing them through", () => {
    expect(validateMagicBytes("exe", Buffer.from("MZ"))).toBe(false);
    expect(validateMagicBytes("html", Buffer.from("<html></html>"))).toBe(
      false,
    );
    expect(validateMagicBytes("", Buffer.from("data"))).toBe(false);
  });
});

describe("mimeTypeForExtension", () => {
  it("maps every supported upload extension to a canonical server-side MIME type", () => {
    expect(mimeTypeForExtension("pdf")).toBe("application/pdf");
    expect(mimeTypeForExtension("jpg")).toBe("image/jpeg");
    expect(mimeTypeForExtension("jpeg")).toBe("image/jpeg");
    expect(mimeTypeForExtension("png")).toBe("image/png");
    expect(mimeTypeForExtension("gif")).toBe("image/gif");
    expect(mimeTypeForExtension("webp")).toBe("image/webp");
    expect(mimeTypeForExtension("docx")).toBe(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    expect(mimeTypeForExtension("xlsx")).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    expect(mimeTypeForExtension("pptx")).toBe(
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    );
    expect(mimeTypeForExtension("zip")).toBe("application/zip");
    expect(mimeTypeForExtension("csv")).toBe("text/csv");
    expect(mimeTypeForExtension("txt")).toBe("text/plain");
    expect(mimeTypeForExtension(" PDF ")).toBe("application/pdf");
    expect(mimeTypeForExtension("exe")).toBe("application/octet-stream");
  });
});

describe("isDangerousUploadMime", () => {
  it("flags script-renderable types that can carry stored XSS", () => {
    expect(isDangerousUploadMime("text/html")).toBe(true);
    expect(isDangerousUploadMime("image/svg+xml")).toBe(true);
    expect(isDangerousUploadMime("application/javascript")).toBe(true);
  });

  it("is case-, whitespace-, and parameter-insensitive", () => {
    expect(isDangerousUploadMime("  TEXT/HTML ")).toBe(true);
    expect(isDangerousUploadMime("text/html; charset=utf-8")).toBe(true);
    expect(isDangerousUploadMime("IMAGE/SVG+XML;charset=UTF-8")).toBe(true);
  });

  it("allows ordinary evidence document and image types", () => {
    expect(isDangerousUploadMime("application/pdf")).toBe(false);
    expect(isDangerousUploadMime("image/png")).toBe(false);
    expect(isDangerousUploadMime("application/octet-stream")).toBe(false);
    expect(
      isDangerousUploadMime(
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ),
    ).toBe(false);
  });
});
