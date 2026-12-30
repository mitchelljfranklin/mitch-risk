import { MAX_ATTACHMENT_MB } from "@/lib/upload-limits";

const DANGEROUS_UPLOAD_MIME_TYPES = new Set([
  "text/html",
  "application/xhtml+xml",
  "image/svg+xml",
  "application/javascript",
  "text/javascript",
  "application/x-httpd-php",
  "application/xml",
  "text/xml",
  "application/x-msdownload",
  "application/x-sh",
]);

export const ALLOWED_ATTACHMENT_EXTS = [
  "pdf",
  "png",
  "jpg",
  "jpeg",
  "docx",
  "xlsx",
];

export const MAX_ATTACHMENT_BYTES = MAX_ATTACHMENT_MB * 1024 * 1024;

const MIME_BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  zip: "application/zip",
  csv: "text/csv",
  txt: "text/plain",
};

export function mimeTypeForExtension(extension: string): string {
  return (
    MIME_BY_EXTENSION[extension.trim().toLowerCase()] ??
    "application/octet-stream"
  );
}

export function isDangerousUploadMime(mimeType: string): boolean {
  const normalized = mimeType.split(";")[0]?.trim().toLowerCase() ?? "";
  return DANGEROUS_UPLOAD_MIME_TYPES.has(normalized);
}

const COMPACT_PDF = Buffer.from([0x25, 0x50, 0x44, 0x46]);

const RIFF_HEADER = Buffer.from([0x52, 0x49, 0x46, 0x46]);

const ZIP_SIGNATURES = [
  Buffer.from([0x50, 0x4b, 0x03, 0x04]),
  Buffer.from([0x50, 0x4b, 0x05, 0x06]),
  Buffer.from([0x50, 0x4b, 0x07, 0x08]),
];

const MAGIC_BYTES: Record<string, { bytes: Buffer; offset?: number }> = {
  pdf: { bytes: COMPACT_PDF },
  png: {
    bytes: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  },
  jpg: { bytes: Buffer.from([0xff, 0xd8, 0xff]) },
  jpeg: { bytes: Buffer.from([0xff, 0xd8, 0xff]) },
  gif: {
    bytes: Buffer.from([0x47, 0x49, 0x46, 0x38]),
  },
  webp: {
    bytes: RIFF_HEADER,
    offset: 8,
  },
};

const ZIP_BASED_EXTENSIONS = new Set(["docx", "xlsx", "pptx", "zip"]);
const PLAIN_TEXT_EXTENSIONS = new Set(["txt", "csv"]);

const WEBP_RIFF_SUBTYPE = Buffer.from("WEBP");

function compareMagic(
  buffer: Buffer,
  signature: Buffer,
  offset: number,
): boolean {
  if (buffer.length < offset + signature.length) {
    return false;
  }
  return signature.every((byte, index) => buffer[offset + index] === byte);
}

const UTF16_TEXT_DECODERS = [
  { bom: [0xff, 0xfe] as const, encoding: "utf-16le" as const },
  { bom: [0xfe, 0xff] as const, encoding: "utf-16be" as const },
];

function tryDecodeText(
  buffer: Buffer,
  encoding: "utf-8" | "utf-16le" | "utf-16be" | "windows-1252",
): string | null {
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(buffer);
  } catch (error: unknown) {
    if (error instanceof TypeError) {
      return null;
    }
    throw error;
  }
}

function isSafeDecodedText(text: string): boolean {
  if (text.length === 0) return false;
  for (const character of text) {
    const codePoint = character.codePointAt(0) ?? 0;
    const isAllowedWhitespace =
      codePoint === 0x09 ||
      codePoint === 0x0a ||
      codePoint === 0x0c ||
      codePoint === 0x0d;
    if (isAllowedWhitespace) {
      continue;
    }
    const isControlCharacter =
      codePoint < 0x20 || (codePoint >= 0x7f && codePoint <= 0x9f);
    if (isControlCharacter || codePoint === 0xfffd) {
      return false;
    }
  }
  return true;
}

function isPlainTextBuffer(buffer: Buffer): boolean {
  if (buffer.length === 0) return false;

  if (buffer.length >= 2) {
    for (const candidate of UTF16_TEXT_DECODERS) {
      if (buffer[0] === candidate.bom[0] && buffer[1] === candidate.bom[1]) {
        const decoded = tryDecodeText(buffer.subarray(2), candidate.encoding);
        return decoded !== null && isSafeDecodedText(decoded);
      }
    }
  }

  const utf8 = tryDecodeText(buffer, "utf-8");
  if (utf8 !== null) {
    return isSafeDecodedText(utf8);
  }

  const windows1252 = tryDecodeText(buffer, "windows-1252");
  return windows1252 !== null && isSafeDecodedText(windows1252);
}

export function validateMagicBytes(extension: string, buffer: Buffer): boolean {
  const lowerExt = extension.trim().toLowerCase();

  if (ZIP_BASED_EXTENSIONS.has(lowerExt)) {
    return ZIP_SIGNATURES.some((signature) =>
      compareMagic(buffer, signature, 0),
    );
  }
  if (PLAIN_TEXT_EXTENSIONS.has(lowerExt)) {
    return isPlainTextBuffer(buffer);
  }
  if (lowerExt === "webp") {
    return (
      compareMagic(buffer, RIFF_HEADER, 0) &&
      compareMagic(buffer, WEBP_RIFF_SUBTYPE, 8)
    );
  }

  const signature = MAGIC_BYTES[lowerExt];
  if (!signature) {
    return false;
  }

  return compareMagic(buffer, signature.bytes, signature.offset ?? 0);
}
