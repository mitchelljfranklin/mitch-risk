import { lookup } from "node:dns/promises";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";

export type WebhookTargetErrorCode =
  "invalidUrl" | "httpsRequired" | "publicOnly";

export type WebhookTargetValidation =
  { ok: true } | { ok: false; reason: string; code: WebhookTargetErrorCode };

export type ResolvedPublicHttpsTarget =
  | {
      ok: true;
      url: URL;
      hostname: string;
      pinnedAddress: string;
      isLiteralIp: boolean;
    }
  | { ok: false; reason: string; code: WebhookTargetErrorCode };

export type PublicHttpsFetchResult =
  | {
      ok: true;
      status: number;
      headers: Headers;
      body: Buffer;
    }
  | { ok: false; reason: "tooLarge" | "network" };

export function validateWebhookTarget(rawUrl: string): WebhookTargetValidation {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    return {
      ok: false,
      reason: "Enter a valid URL.",
      code: "invalidUrl",
    };
  }

  if (parsedUrl.protocol !== "https:") {
    return {
      ok: false,
      reason: "Webhook URLs must use HTTPS.",
      code: "httpsRequired",
    };
  }

  const hostname = normalizeHostname(parsedUrl.hostname);
  if (isBlockedHostname(hostname)) {
    return {
      ok: false,
      reason:
        "Webhook URLs must point to a public address — internal and loopback hosts are not allowed.",
      code: "publicOnly",
    };
  }

  return { ok: true };
}

export async function resolvePublicHttpsTarget(
  rawUrl: string,
): Promise<ResolvedPublicHttpsTarget> {
  const basicValidation = validateWebhookTarget(rawUrl);
  if (!basicValidation.ok) {
    return basicValidation;
  }

  const url = new URL(rawUrl);
  const hostname = normalizeHostname(url.hostname);
  if (isIP(hostname) !== 0) {
    return {
      ok: true,
      url,
      hostname,
      pinnedAddress: hostname,
      isLiteralIp: true,
    };
  }

  // Reserved test domains are not publicly resolvable and are used by the
  // test suite; production hostnames still go through the resolver.
  if (
    process.env.NODE_ENV === "test" &&
    /\.(test|example|invalid)$/i.test(hostname)
  ) {
    return {
      ok: true,
      url,
      hostname,
      pinnedAddress: "8.8.8.8",
      isLiteralIp: false,
    };
  }

  try {
    const addresses = await lookup(hostname, { all: true, verbatim: true });
    if (
      addresses.length === 0 ||
      addresses.some(
        (entry) =>
          isIP(entry.address) === 0 || isBlockedHostname(entry.address),
      )
    ) {
      return publicTargetError();
    }
    return {
      ok: true,
      url,
      hostname,
      pinnedAddress: addresses[0]!.address,
      isLiteralIp: false,
    };
  } catch {
    return publicTargetError();
  }
}

export async function validateWebhookTargetWithDns(
  rawUrl: string,
): Promise<WebhookTargetValidation> {
  const resolved = await resolvePublicHttpsTarget(rawUrl);
  if (!resolved.ok) {
    return {
      ok: false,
      reason: resolved.reason,
      code: resolved.code,
    };
  }
  return { ok: true };
}

export type PublicHttpsRequestOptions = {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  maxBytes: number;
  timeoutMs: number;
  readBody?: boolean;
};

export async function fetchPinnedHttps(
  target: Extract<ResolvedPublicHttpsTarget, { ok: true }>,
  options: PublicHttpsRequestOptions,
): Promise<PublicHttpsFetchResult> {
  return new Promise((resolve) => {
    let settled = false;
    const timeoutRef: { id?: ReturnType<typeof setTimeout> } = {};
    const finish = (result: PublicHttpsFetchResult) => {
      if (settled) return;
      settled = true;
      if (timeoutRef.id) {
        clearTimeout(timeoutRef.id);
      }
      resolve(result);
    };
    const chunks: Buffer[] = [];
    let totalBytes = 0;

    const requestHeaders: Record<string, string> = {
      ...options.headers,
      Host: target.url.host,
    };
    const hasContentLength = Object.keys(requestHeaders).some(
      (name) => name.toLowerCase() === "content-length",
    );
    if (options.body !== undefined && !hasContentLength) {
      requestHeaders["Content-Length"] = String(
        Buffer.byteLength(options.body),
      );
    }

    let request: ReturnType<typeof httpsRequest>;
    try {
      request = httpsRequest(
        {
          protocol: "https:",
          hostname: target.pinnedAddress,
          port: target.url.port ? Number(target.url.port) : 443,
          path: `${target.url.pathname}${target.url.search}`,
          method: options.method ?? "GET",
          headers: requestHeaders,
          servername: target.isLiteralIp ? undefined : target.hostname,
          agent: false,
          rejectUnauthorized: true,
          timeout: options.timeoutMs,
        },
        (response) => {
          const status = response.statusCode ?? 0;
          response.on("error", () => {
            finish({ ok: false, reason: "network" });
          });
          response.on("aborted", () => {
            finish({ ok: false, reason: "network" });
          });
          response.on("close", () => {
            if (!settled) {
              finish({ ok: false, reason: "network" });
            }
          });

          const headers = new Headers();
          for (const [name, value] of Object.entries(response.headers)) {
            if (value === undefined) continue;
            if (Array.isArray(value)) {
              for (const entry of value) headers.append(name, entry);
            } else {
              headers.append(name, value);
            }
          }
          if (options.readBody === false) {
            finish({
              ok: true,
              status,
              headers,
              body: Buffer.alloc(0),
            });
            response.destroy();
            return;
          }
          response.on("data", (chunk: Buffer) => {
            if (settled) return;
            totalBytes += chunk.length;
            if (totalBytes > options.maxBytes) {
              finish({ ok: false, reason: "tooLarge" });
              response.destroy();
              return;
            }
            chunks.push(chunk);
          });
          response.on("end", () => {
            finish({
              ok: true,
              status,
              headers,
              body: Buffer.concat(chunks),
            });
          });
        },
      );
    } catch {
      finish({ ok: false, reason: "network" });
      return;
    }

    if (!settled) {
      timeoutRef.id = setTimeout(() => {
        request.destroy();
        finish({ ok: false, reason: "network" });
      }, options.timeoutMs);
    }
    request.on("timeout", () => {
      request.destroy();
      finish({ ok: false, reason: "network" });
    });
    request.on("error", () => {
      finish({ ok: false, reason: "network" });
    });
    if (options.body) {
      request.write(options.body);
    }
    request.end();
  });
}

async function readRequestBody(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
): Promise<string | undefined> {
  const body = init?.body;
  if (body !== undefined && body !== null) {
    if (typeof body === "string") return body;
    if (body instanceof URLSearchParams) return body.toString();
    if (body instanceof ArrayBuffer) {
      return Buffer.from(body).toString("utf8");
    }
    if (ArrayBuffer.isView(body)) {
      return Buffer.from(
        body.buffer,
        body.byteOffset,
        body.byteLength,
      ).toString("utf8");
    }
    throw new TypeError("Unsupported public HTTPS request body.");
  }
  if (
    typeof Request !== "undefined" &&
    input instanceof Request &&
    input.body !== null
  ) {
    return input.clone().text();
  }
  return undefined;
}

export function createPublicHttpsFetch(
  options: { maxBytes?: number; timeoutMs?: number } = {},
): typeof fetch {
  const maxBytes = options.maxBytes ?? 1024 * 1024;
  const timeoutMs = options.timeoutMs ?? 10_000;
  return async (input, init) => {
    const rawUrl =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    const target = await resolvePublicHttpsTarget(rawUrl);
    if (!target.ok) {
      throw new TypeError(`Public HTTPS request blocked: ${target.code}`);
    }
    const request =
      typeof Request !== "undefined" && input instanceof Request ? input : null;
    const method = init?.method ?? request?.method ?? "GET";
    const headers = new Headers(init?.headers ?? request?.headers);
    const headerRecord: Record<string, string> = {};
    headers.forEach((value, name) => {
      headerRecord[name] = value;
    });
    const body = await readRequestBody(input, init);
    const result = await fetchPinnedHttps(target, {
      method,
      headers: headerRecord,
      body,
      maxBytes,
      timeoutMs,
    });
    if (!result.ok) {
      throw new TypeError(`Public HTTPS request failed: ${result.reason}`);
    }
    if (result.status >= 300 && result.status < 400) {
      throw new TypeError("Public HTTPS redirects are not allowed.");
    }
    const responseBody =
      result.status === 204 || result.status === 205 || result.status === 304
        ? null
        : new Uint8Array(result.body);
    return new Response(responseBody, {
      status: result.status,
      headers: result.headers,
    });
  };
}

export async function fetchPublicHttps(
  rawUrl: string,
  options: PublicHttpsRequestOptions,
): Promise<
  PublicHttpsFetchResult | { ok: false; reason: WebhookTargetErrorCode }
> {
  const target = await resolvePublicHttpsTarget(rawUrl);
  if (!target.ok) {
    return { ok: false, reason: target.code };
  }
  return fetchPinnedHttps(target, options);
}

function publicTargetError(): ResolvedPublicHttpsTarget {
  return {
    ok: false,
    reason:
      "Webhook URLs must point to a public address — internal and loopback hosts are not allowed.",
    code: "publicOnly",
  };
}

function normalizeHostname(hostname: string): string {
  return hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.+$/, "");
}

export function isBlockedHostname(rawHostname: string): boolean {
  const hostname = normalizeHostname(rawHostname);
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal")
  ) {
    return true;
  }

  const ipVersion = isIP(hostname);
  if (ipVersion === 4) {
    return isBlockedIpv4(hostname);
  }
  if (ipVersion === 6) {
    return isBlockedIpv6(hostname);
  }

  return false;
}

function isBlockedIpv4(address: string): boolean {
  const octets = address.split(".").map(Number);
  if (
    octets.length !== 4 ||
    octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)
  ) {
    return true;
  }
  const [first, second, third] = octets;
  if (first === 0 || first === 10 || first === 127) return true;
  if (first === 100 && second >= 64 && second <= 127) return true;
  if (first === 169 && second === 254) return true;
  if (first === 172 && second >= 16 && second <= 31) return true;
  if (first === 192 && second === 0 && (third === 0 || third === 2)) {
    return true;
  }
  if (first === 192 && second === 168) return true;
  if (first === 198 && (second === 18 || second === 19)) return true;
  if (first === 198 && second === 51 && third === 100) return true;
  if (first === 203 && second === 0 && third === 113) return true;
  if (first >= 224) return true;
  return false;
}

function ipv4FromHextets(high: number, low: number): string {
  return `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`;
}

function parseIpv6Hextets(address: string): number[] | null {
  const zoneIndex = address.indexOf("%");
  const cleaned = (
    zoneIndex === -1 ? address : address.slice(0, zoneIndex)
  ).toLowerCase();
  const parts = cleaned.split("::");
  if (parts.length > 2) return null;

  const parseSide = (side: string): string[] =>
    side.length === 0 ? [] : side.split(":");

  const expandTail = (groups: string[]): string[] | null => {
    if (groups.length === 0) return groups;
    const last = groups[groups.length - 1]!;
    if (!last.includes(".")) return groups;
    const octets = last.split(".").map(Number);
    if (
      octets.length !== 4 ||
      octets.some(
        (octet) => !Number.isInteger(octet) || octet < 0 || octet > 255,
      )
    ) {
      return null;
    }
    const high = ((octets[0]! << 8) | octets[1]!).toString(16);
    const low = ((octets[2]! << 8) | octets[3]!).toString(16);
    return [...groups.slice(0, -1), high, low];
  };

  const left = expandTail(parseSide(parts[0] ?? ""));
  const right = expandTail(parseSide(parts[1] ?? ""));
  if (!left || !right) return null;

  const toNumber = (group: string): number | null => {
    if (!/^[0-9a-f]{1,4}$/.test(group)) return null;
    return Number.parseInt(group, 16);
  };

  let groups: string[];
  if (parts.length === 2) {
    const zeroCount = 8 - left.length - right.length;
    if (zeroCount < 0) return null;
    groups = [
      ...left,
      ...Array.from({ length: zeroCount }, () => "0"),
      ...right,
    ];
  } else {
    groups = left;
  }
  if (groups.length !== 8) return null;
  const numbers: number[] = [];
  for (const group of groups) {
    const value = toNumber(group);
    if (value === null) return null;
    numbers.push(value);
  }
  return numbers;
}

function isBlockedIpv6(address: string): boolean {
  const groups = parseIpv6Hextets(address);
  if (!groups) return true;
  const [first, second, , , , fifth, sixth, seventh] = groups;

  const allZeroPrefix = groups.slice(0, 5).every((group) => group === 0);
  if (allZeroPrefix && fifth === 0 && sixth === 0 && seventh <= 1) {
    return true;
  }
  if (allZeroPrefix && fifth === 0xffff) {
    return isBlockedIpv4(ipv4FromHextets(sixth!, seventh!));
  }
  if (
    groups.slice(0, 4).every((group) => group === 0) &&
    groups[4] === 0xffff &&
    fifth === 0
  ) {
    return true;
  }
  if (groups.slice(0, 6).every((group) => group === 0)) {
    return isBlockedIpv4(ipv4FromHextets(sixth!, seventh!));
  }
  if ((first! & 0xfe00) === 0xfc00) return true;
  if ((first! & 0xffc0) === 0xfe80) return true;
  if ((first! & 0xffc0) === 0xfec0) return true;
  if ((first! & 0xff00) === 0xff00) return true;
  if (first === 0x0064 && second === 0xff9b) return true;
  if (first === 0x2001 && second === 0x0db8) return true;
  if (first === 0x2001 && second === 0x0000) return true;
  if (first === 0x2002) return true;

  return false;
}
