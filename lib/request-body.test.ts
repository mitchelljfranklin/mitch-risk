import { describe, expect, it } from "vitest";

import {
  readFormDataWithinLimit,
  readJsonBodyWithinLimit,
} from "@/lib/request-body";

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

describe("readFormDataWithinLimit", () => {
  it("parses multipart form data within the limit", async () => {
    const formData = new FormData();
    formData.set("assessmentQuestionId", "question-1");
    formData.set(
      "file",
      new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], "policy.pdf", {
        type: "application/pdf",
      }),
    );
    const request = new Request("http://localhost/test", {
      method: "POST",
      body: formData,
    });

    const result = await readFormDataWithinLimit(request, 1024 * 1024);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.formData.get("assessmentQuestionId")).toBe("question-1");
    const file = result.formData.get("file");
    expect(file).toBeInstanceOf(File);
    expect((file as File).name).toBe("policy.pdf");
  });

  it("reports declared and streamed oversized bodies as tooLarge", async () => {
    const declared = new Request("http://localhost/test", {
      method: "POST",
      headers: {
        "content-type": "multipart/form-data; boundary=test",
        "content-length": "2048",
      },
      body: new Uint8Array(16),
    });
    await expect(readFormDataWithinLimit(declared, 1024)).resolves.toEqual({
      ok: false,
      reason: "tooLarge",
    });
    expect(declared.bodyUsed).toBe(false);

    const streamed = new Request("http://localhost/test", {
      method: "POST",
      headers: { "content-type": "multipart/form-data; boundary=test" },
      body: new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array(1024));
          controller.enqueue(new Uint8Array(1));
        },
      }),
      duplex: "half",
    } as RequestInit & { duplex: "half" });
    await expect(readFormDataWithinLimit(streamed, 1024)).resolves.toEqual({
      ok: false,
      reason: "tooLarge",
    });
  });

  it("reports malformed multipart bodies as invalid", async () => {
    const missingType = new Request("http://localhost/test", {
      method: "POST",
      body: "plain text",
    });
    await expect(readFormDataWithinLimit(missingType, 1024)).resolves.toEqual({
      ok: false,
      reason: "invalid",
    });

    const brokenMultipart = new Request("http://localhost/test", {
      method: "POST",
      headers: { "content-type": "multipart/form-data; boundary=broken" },
      body: "not multipart",
    });
    await expect(
      readFormDataWithinLimit(brokenMultipart, 1024),
    ).resolves.toEqual({
      ok: false,
      reason: "invalid",
    });
  });
});
