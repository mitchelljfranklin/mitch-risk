const INLINE_SAFE_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
]);

export type EvidenceFileRecord = {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
};

export function inlineSafeContentType(mimeType: string): string {
  return INLINE_SAFE_MIME_TYPES.has(mimeType)
    ? mimeType
    : "application/octet-stream";
}

export function buildEvidenceFileResponse({
  request,
  evidence,
  data,
}: {
  request: Request;
  evidence: EvidenceFileRecord;
  data: Buffer;
}): Response {
  const inlineRequested =
    new URL(request.url).searchParams.get("inline") === "true";
  const isInline =
    inlineRequested && INLINE_SAFE_MIME_TYPES.has(evidence.mimeType);
  const contentType = isInline
    ? inlineSafeContentType(evidence.mimeType)
    : "application/octet-stream";

  return new Response(new Uint8Array(data), {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": isInline
        ? `inline; filename="${encodeURIComponent(evidence.fileName)}"`
        : `attachment; filename="${encodeURIComponent(evidence.fileName)}"`,
      "Content-Length": String(data.length),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      Vary: "Cookie",
    },
  });
}
