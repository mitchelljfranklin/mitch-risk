export const MAX_UPLOAD_FILENAME_BYTES = 255;

const UNSAFE_FILENAME_CHARACTERS =
  /[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]/g;

function getBaseName(fileName: string): string {
  const normalizedSeparators = fileName.replace(/\\/g, "/");
  const lastSeparator = normalizedSeparators.lastIndexOf("/");
  return lastSeparator >= 0
    ? normalizedSeparators.slice(lastSeparator + 1)
    : normalizedSeparators;
}

function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

function truncateUtf8Bytes(value: string, maxBytes: number): string {
  if (maxBytes <= 0) return "";
  let result = "";
  let usedBytes = 0;
  for (const character of value) {
    const characterBytes = utf8ByteLength(character);
    if (usedBytes + characterBytes > maxBytes) break;
    result += character;
    usedBytes += characterBytes;
  }
  return result;
}

export function getUploadExtension(fileName: string): string {
  const baseName = getBaseName(fileName).trim();
  const lastDot = baseName.lastIndexOf(".");
  if (lastDot <= 0 || lastDot === baseName.length - 1) {
    return "";
  }
  return baseName.slice(lastDot + 1).toLowerCase();
}

export function normalizeUploadFileName(fileName: string): string {
  const baseName = getBaseName(fileName);
  const extension = getUploadExtension(baseName);
  const sanitized = baseName
    .normalize("NFC")
    .replace(UNSAFE_FILENAME_CHARACTERS, "")
    .trim();

  if (!extension) {
    const truncated = truncateUtf8Bytes(
      sanitized || "file",
      MAX_UPLOAD_FILENAME_BYTES,
    );
    return truncated || "file";
  }

  const suffix = `.${extension}`;
  let stem = sanitized;
  if (stem.toLowerCase().endsWith(suffix)) {
    stem = stem.slice(0, stem.length - suffix.length);
  }
  stem = stem.replace(/[. ]+$/g, "");
  if (!stem || stem === "." || stem === "..") {
    stem = "file";
  }
  const maxStemBytes = MAX_UPLOAD_FILENAME_BYTES - utf8ByteLength(suffix);
  const truncatedStem = truncateUtf8Bytes(stem, maxStemBytes);
  return `${truncatedStem || "file"}${suffix}`;
}
