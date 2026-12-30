export const MAX_UPLOAD_MB = 100;
export const MAX_ATTACHMENT_MB = 20;
export const MULTIPART_OVERHEAD_MB = 5;
export const MULTIPART_OVERHEAD_BYTES = MULTIPART_OVERHEAD_MB * 1024 * 1024;

export const UPLOAD_EXTENSIONS = [
  "pdf",
  "png",
  "jpg",
  "jpeg",
  "docx",
  "xlsx",
  "csv",
  "txt",
  "zip",
  "pptx",
] as const;

export const DEFAULT_UPLOAD_EXTENSIONS = [
  "pdf",
  "png",
  "jpg",
  "jpeg",
  "docx",
  "xlsx",
] as const;

export type UploadExtension = (typeof UPLOAD_EXTENSIONS)[number];

export function isUploadExtension(value: string): value is UploadExtension {
  return (UPLOAD_EXTENSIONS as readonly string[]).includes(value);
}
