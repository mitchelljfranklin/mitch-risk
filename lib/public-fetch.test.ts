import { EventEmitter } from "node:events";

import { beforeEach, describe, expect, it, vi } from "vitest";

const dnsLookupMock = vi.hoisted(() => vi.fn());
const httpsRequestMock = vi.hoisted(() => vi.fn());

vi.mock("node:dns/promises", () => ({
  lookup: dnsLookupMock,
}));

vi.mock("node:https", () => ({
  request: httpsRequestMock,
}));

import { createPublicHttpsFetch, fetchPublicHttps } from "@/lib/public-fetch";

let capturedRequestOptions:
  | {
      hostname?: string;
      servername?: string;
      path?: string;
      method?: string;
      headers?: Record<string, string>;
    }
  | undefined;
let capturedRequest:
  (EventEmitter & { destroy: ReturnType<typeof vi.fn> }) | undefined;
let capturedResponse:
  | (EventEmitter & {
      destroy: ReturnType<typeof vi.fn>;
    })
  | undefined;
let capturedWrittenBody: string | undefined;

function configureHttpsResponse(spec: {
  status?: number;
  headers?: Record<string, string>;
  chunks?: Buffer[];
  emitEnd?: boolean;
}) {
  httpsRequestMock.mockImplementation(
    (
      options: {
        hostname?: string;
        servername?: string;
        path?: string;
        method?: string;
        headers?: Record<string, string>;
      },
      callback: (response: EventEmitter) => void,
    ) => {
      capturedRequestOptions = options;
      const request = new EventEmitter() as EventEmitter & {
        write: ReturnType<typeof vi.fn>;
        destroy: ReturnType<typeof vi.fn>;
        end: ReturnType<typeof vi.fn>;
      };
      request.write = vi.fn((body: string) => {
        capturedWrittenBody = body;
      });
      request.destroy = vi.fn();
      request.end = vi.fn(() => {
        const response = new EventEmitter() as EventEmitter & {
          statusCode: number;
          headers: Record<string, string>;
          destroy: ReturnType<typeof vi.fn>;
        };
        response.statusCode = spec.status ?? 200;
        response.headers = spec.headers ?? {};
        response.destroy = vi.fn();
        capturedResponse = response;
        callback(response);
        queueMicrotask(() => {
          for (const chunk of spec.chunks ?? []) {
            response.emit("data", chunk);
          }
          if (spec.emitEnd !== false) {
            response.emit("end");
          }
        });
      });
      capturedRequest = request;
      return request;
    },
  );
}

beforeEach(() => {
  dnsLookupMock.mockReset();
  httpsRequestMock.mockReset();
  capturedRequestOptions = undefined;
  capturedRequest = undefined;
  capturedResponse = undefined;
  capturedWrittenBody = undefined;
});

describe("public HTTPS fetch", () => {
  it("pins the validated DNS address and does not re-resolve the hostname", async () => {
    dnsLookupMock
      .mockResolvedValueOnce([{ address: "8.8.8.8", family: 4 }])
      .mockResolvedValue([{ address: "127.0.0.1", family: 4 }]);
    configureHttpsResponse({
      headers: { "content-type": "image/png" },
      chunks: [Buffer.from("image-bytes")],
    });

    const result = await fetchPublicHttps(
      "https://rebind.example.com/logo.png",
      { maxBytes: 1024, timeoutMs: 1000 },
    );

    expect(result).toMatchObject({ ok: true, status: 200 });
    if (result.ok) {
      expect(result.body.toString()).toBe("image-bytes");
      expect(result.headers.get("content-type")).toBe("image/png");
    }
    expect(dnsLookupMock).toHaveBeenCalledTimes(1);
    expect(capturedRequestOptions?.hostname).toBe("8.8.8.8");
    expect(capturedRequestOptions?.servername).toBe("rebind.example.com");
    expect(capturedRequestOptions?.headers?.Host).toBe("rebind.example.com");
    expect(capturedRequestOptions?.path).toBe("/logo.png");
  });

  it("rejects hosts resolving to private addresses without connecting", async () => {
    dnsLookupMock.mockResolvedValue([{ address: "10.0.0.5", family: 4 }]);

    await expect(
      fetchPublicHttps("https://internal.example.com/logo.png", {
        maxBytes: 1024,
        timeoutMs: 1000,
      }),
    ).resolves.toEqual({ ok: false, reason: "publicOnly" });
    expect(httpsRequestMock).not.toHaveBeenCalled();
  });

  it("aborts a chunked response that exceeds the byte limit", async () => {
    dnsLookupMock.mockResolvedValue([{ address: "8.8.8.8", family: 4 }]);
    configureHttpsResponse({
      chunks: [Buffer.alloc(700), Buffer.alloc(700)],
    });

    const result = await fetchPublicHttps(
      "https://oversize.example.com/logo.png",
      { maxBytes: 1024, timeoutMs: 1000 },
    );

    expect(result).toEqual({ ok: false, reason: "tooLarge" });
    expect(capturedResponse?.destroy).toHaveBeenCalled();
  });

  it("maps request errors to a network failure", async () => {
    dnsLookupMock.mockResolvedValue([{ address: "8.8.8.8", family: 4 }]);
    httpsRequestMock.mockImplementation(() => {
      const request = new EventEmitter() as EventEmitter & {
        write: ReturnType<typeof vi.fn>;
        destroy: ReturnType<typeof vi.fn>;
        end: ReturnType<typeof vi.fn>;
      };
      request.write = vi.fn();
      request.destroy = vi.fn();
      request.end = vi.fn(() => {
        queueMicrotask(() =>
          request.emit("error", new Error("connect failed")),
        );
      });
      return request;
    });

    await expect(
      fetchPublicHttps("https://down.example.com/logo.png", {
        maxBytes: 1024,
        timeoutMs: 1000,
      }),
    ).resolves.toEqual({ ok: false, reason: "network" });
  });

  it("maps synchronous request construction failures to a network failure", async () => {
    dnsLookupMock.mockResolvedValue([{ address: "8.8.8.8", family: 4 }]);
    httpsRequestMock.mockImplementation(() => {
      throw new Error("Port should be >= 0 and < 65536");
    });

    await expect(
      fetchPublicHttps("https://port.example.com:0/logo.png", {
        maxBytes: 1024,
        timeoutMs: 1000,
      }),
    ).resolves.toEqual({ ok: false, reason: "network" });
  });

  it("enforces a total deadline even while chunks keep arriving", async () => {
    vi.useFakeTimers();
    try {
      dnsLookupMock.mockResolvedValue([{ address: "8.8.8.8", family: 4 }]);
      configureHttpsResponse({
        chunks: [Buffer.from("partial")],
        emitEnd: false,
      });

      const pending = fetchPublicHttps("https://slow.example.com/logo.png", {
        maxBytes: 1024,
        timeoutMs: 1000,
      });
      await vi.advanceTimersByTimeAsync(1000);

      await expect(pending).resolves.toEqual({ ok: false, reason: "network" });
      expect(capturedRequest?.destroy).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("sends Content-Length for POST bodies", async () => {
    dnsLookupMock.mockResolvedValue([{ address: "8.8.8.8", family: 4 }]);
    configureHttpsResponse({ status: 204 });
    const body = JSON.stringify({ event: "TEST" });

    const result = await fetchPublicHttps("https://hooks.example.com/event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      maxBytes: 1024,
      timeoutMs: 1000,
    });

    expect(result).toMatchObject({ ok: true, status: 204 });
    expect(capturedRequestOptions?.method).toBe("POST");
    expect(capturedRequestOptions?.headers?.["Content-Length"]).toBe(
      String(Buffer.byteLength(body)),
    );
    expect(capturedWrittenBody).toBe(body);
  });

  it("tears down an endless response body when readBody is false", async () => {
    dnsLookupMock.mockResolvedValue([{ address: "8.8.8.8", family: 4 }]);
    configureHttpsResponse({
      status: 202,
      chunks: [Buffer.alloc(128 * 1024)],
      emitEnd: false,
    });

    const result = await fetchPublicHttps("https://hooks.example.com/event", {
      method: "POST",
      body: "{}",
      maxBytes: 1024,
      timeoutMs: 1000,
      readBody: false,
    });

    expect(result).toMatchObject({ ok: true, status: 202 });
    expect(capturedResponse?.destroy).toHaveBeenCalled();
  });

  it("rejects mapped, translated, 6to4, Teredo, and site-local IPv6 resolver results", async () => {
    for (const address of [
      "0:0:0:0:0:ffff:7f00:1",
      "::ffff:0:7f00:1",
      "::ffff:0:0808:0808",
      "::7f00:1",
      "2002:c0a8:0101::1",
      "2001:0000:4136:e378:8000:63bf:3fff:fdd2",
      "fec0::1",
    ]) {
      dnsLookupMock.mockResolvedValueOnce([{ address, family: 6 }]);
      await expect(
        fetchPublicHttps("https://v6.example.com/logo.png", {
          maxBytes: 1024,
          timeoutMs: 1000,
        }),
      ).resolves.toEqual({ ok: false, reason: "publicOnly" });
    }
    expect(httpsRequestMock).not.toHaveBeenCalled();

    dnsLookupMock.mockResolvedValueOnce([
      { address: "2606:4700:4700::1111", family: 6 },
    ]);
    configureHttpsResponse({ chunks: [] });
    const publicResult = await fetchPublicHttps(
      "https://v6.example.com/logo.png",
      { maxBytes: 1024, timeoutMs: 1000 },
    );
    expect(publicResult).toMatchObject({ ok: true });
    expect(capturedRequestOptions?.hostname).toBe("2606:4700:4700::1111");
  });
});

describe("guarded public HTTPS fetch", () => {
  it("blocks non-HTTPS, private, and rebinding targets", async () => {
    const guardedFetch = createPublicHttpsFetch();
    await expect(
      guardedFetch("http://issuer.example.com/discovery"),
    ).rejects.toThrow("httpsRequired");
    await expect(guardedFetch("https://127.0.0.1/discovery")).rejects.toThrow(
      "publicOnly",
    );

    dnsLookupMock.mockResolvedValue([{ address: "10.0.0.8", family: 4 }]);
    await expect(
      guardedFetch("https://issuer.example.com/discovery"),
    ).rejects.toThrow("publicOnly");
    expect(httpsRequestMock).not.toHaveBeenCalled();
  });

  it("rejects redirects instead of following them", async () => {
    dnsLookupMock.mockResolvedValue([{ address: "8.8.8.8", family: 4 }]);
    configureHttpsResponse({
      status: 302,
      headers: { location: "https://127.0.0.1/token" },
    });
    await expect(
      createPublicHttpsFetch()("https://issuer.example.com/discovery"),
    ).rejects.toThrow("redirects are not allowed");
  });

  it("pins DNS and forwards method, headers, and form body", async () => {
    dnsLookupMock.mockResolvedValue([{ address: "8.8.8.8", family: 4 }]);
    configureHttpsResponse({
      status: 200,
      headers: { "content-type": "application/json" },
      chunks: [Buffer.from('{"ok":true}')],
    });
    const response = await createPublicHttpsFetch()(
      "https://issuer.example.com/token",
      {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          authorization: "Basic abc",
        },
        body: new URLSearchParams({ grant_type: "authorization_code" }),
      },
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ok: true });
    expect(dnsLookupMock).toHaveBeenCalledTimes(1);
    expect(capturedRequestOptions?.hostname).toBe("8.8.8.8");
    expect(capturedRequestOptions?.servername).toBe("issuer.example.com");
    expect(capturedRequestOptions?.method).toBe("POST");
    expect(capturedRequestOptions?.headers?.authorization).toBe("Basic abc");
    expect(capturedWrittenBody).toBe("grant_type=authorization_code");
  });
});
