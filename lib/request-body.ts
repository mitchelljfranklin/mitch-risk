export type JsonBodyResult = { ok: true; data: unknown } | { ok: false };

export type BodyLimitFailureReason = "tooLarge" | "invalid";

export type FormDataBodyResult =
  | { ok: true; formData: FormData }
  | { ok: false; reason: BodyLimitFailureReason };

type BodyBytesResult =
  | { ok: true; bytes: Uint8Array<ArrayBuffer> }
  | { ok: false; reason: BodyLimitFailureReason };

async function readBodyBytesWithinLimit(
  request: Request,
  maxBytes: number,
): Promise<BodyBytesResult> {
  const declaredLength = request.headers.get("content-length");
  if (declaredLength !== null) {
    const parsedLength = Number(declaredLength);
    if (!Number.isFinite(parsedLength) || parsedLength < 0) {
      return { ok: false, reason: "invalid" };
    }
    if (parsedLength > maxBytes) {
      return { ok: false, reason: "tooLarge" };
    }
  }
  if (!request.body) {
    return { ok: true, bytes: new Uint8Array(0) };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalLength = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalLength += value.byteLength;
      if (totalLength > maxBytes) {
        await reader.cancel();
        return { ok: false, reason: "tooLarge" };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, reason: "invalid" };
  }

  const combined = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, bytes: combined };
}

export async function readJsonBodyWithinLimit(
  request: Request,
  maxBytes: number,
): Promise<JsonBodyResult> {
  const body = await readBodyBytesWithinLimit(request, maxBytes);
  if (!body.ok) {
    return { ok: false };
  }
  try {
    const data: unknown = JSON.parse(new TextDecoder().decode(body.bytes));
    return { ok: true, data };
  } catch {
    return { ok: false };
  }
}

export async function readFormDataWithinLimit(
  request: Request,
  maxBytes: number,
): Promise<FormDataBodyResult> {
  const body = await readBodyBytesWithinLimit(request, maxBytes);
  if (!body.ok) {
    return body;
  }
  const contentType = request.headers.get("content-type");
  if (!contentType) {
    return { ok: false, reason: "invalid" };
  }
  try {
    const parsedRequest = new Request("http://localhost/", {
      method: "POST",
      headers: { "content-type": contentType },
      body: body.bytes,
    });
    return { ok: true, formData: await parsedRequest.formData() };
  } catch {
    return { ok: false, reason: "invalid" };
  }
}
