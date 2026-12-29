import { describe, expect, it } from "vitest";

import { readJsonBodyWithinLimit } from "@/lib/request-body";

describe("readJsonBodyWithinLimit", () => {
  it("parses JSON within the limit", async () => {
    const request = new Request("http://localhost/test", {
      method: "POST",
      body: JSON.stringify({ ok: true }),
    });
    await expect(readJsonBodyWithinLimit(request, 1024)).resolves.toEqual({
      ok: true,
      data: { ok: true },
    });
  });

  it("rejects oversized declared and streamed bodies and invalid JSON", async () => {
    const declared = new Request("http://localhost/test", {
      method: "POST",
      headers: { "content-length": "2048" },
      body: JSON.stringify({ ok: true }),
    });
    await expect(readJsonBodyWithinLimit(declared, 1024)).resolves.toEqual({
      ok: false,
    });

    const streamed = new Request("http://localhost/test", {
      method: "POST",
      body: JSON.stringify({ value: "x".repeat(2000) }),
    });
    await expect(readJsonBodyWithinLimit(streamed, 1024)).resolves.toEqual({
      ok: false,
    });

    const invalid = new Request("http://localhost/test", {
      method: "POST",
      body: "not json",
    });
    await expect(readJsonBodyWithinLimit(invalid, 1024)).resolves.toEqual({
      ok: false,
    });
  });
});
