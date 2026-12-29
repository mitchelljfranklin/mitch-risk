import { describe, expect, it, vi } from "vitest";

import { apiError, runApiHandler } from "@/lib/api-response";
import { RateLimitedError } from "@/lib/api-errors";

describe("apiError", () => {
  it("returns a JSON error body with the given status", async () => {
    const response = apiError("Forbidden", 403);
    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({ error: "Forbidden" });
  });
});

describe("runApiHandler", () => {
  it("passes through the handler's response with private no-store caching", async () => {
    const response = await runApiHandler(async () =>
      Response.json({ ok: true }, { status: 200 }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(response.headers.get("Vary")).toBe("Authorization, Cookie");
    await expect(response.json()).resolves.toEqual({ ok: true });
  });

  it("adds private no-store caching to CSV and error responses", async () => {
    const csvResponse = await runApiHandler(
      async () =>
        new Response("id,name\n", {
          headers: { "Content-Type": "text/csv" },
        }),
    );
    expect(csvResponse.headers.get("Cache-Control")).toBe("private, no-store");
    await expect(csvResponse.text()).resolves.toBe("id,name\n");

    const errorResponse = await runApiHandler(async () =>
      apiError("Forbidden", 403),
    );
    expect(errorResponse.headers.get("Cache-Control")).toBe(
      "private, no-store",
    );
  });

  it("preserves explicit public caching only when the handler opts in", async () => {
    const publicResponse = await runApiHandler(
      async () =>
        new Response(new Uint8Array([1, 2, 3]), {
          headers: { "Cache-Control": "public, max-age=3600" },
        }),
      { allowPublicCache: true },
    );
    expect(publicResponse.headers.get("Cache-Control")).toBe(
      "public, max-age=3600",
    );
    expect(publicResponse.headers.get("Vary")).toBeNull();

    const defaultResponse = await runApiHandler(
      async () =>
        new Response("image", {
          headers: { "Cache-Control": "public, max-age=3600" },
        }),
    );
    expect(defaultResponse.headers.get("Cache-Control")).toBe(
      "private, no-store",
    );
    expect(defaultResponse.headers.get("Vary")).toBe("Authorization, Cookie");

    const errorResponse = await runApiHandler(
      async () =>
        new Response("missing", {
          status: 404,
          headers: { "Cache-Control": "public, max-age=3600" },
        }),
      { allowPublicCache: true },
    );
    expect(errorResponse.headers.get("Cache-Control")).toBe(
      "private, no-store",
    );
  });

  it("returns a generic 500 and hides internals when the handler throws", async () => {
    const consoleSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const response = await runApiHandler(async () => {
      throw new Error("secret database connection string leaked");
    });
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: "Internal error" });
    consoleSpy.mockRestore();
  });

  it("returns 429 with Retry-After when the handler hits a rate limit", async () => {
    const response = await runApiHandler(async () => {
      throw new RateLimitedError();
    });
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("60");
    await expect(response.json()).resolves.toEqual({
      error: "Too many requests",
    });
  });

  it("uses the remaining window for Retry-After when provided", async () => {
    const response = await runApiHandler(async () => {
      throw new RateLimitedError(12);
    });
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("12");
  });
});
