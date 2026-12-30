import { describe, expect, it } from "vitest";

import { buildEvidenceFileResponse } from "@/lib/evidence-file";

describe("buildEvidenceFileResponse", () => {
  it("sets Content-Length from the actual response body length", async () => {
    const request = new Request("http://localhost/api/files/e1?inline=true");
    const response = buildEvidenceFileResponse({
      request,
      evidence: {
        fileName: "policy.pdf",
        mimeType: "application/pdf",
        sizeBytes: 999,
      },
      data: Buffer.from("actual-body"),
    });

    expect(response.headers.get("Content-Length")).toBe("11");
    expect(response.headers.get("Content-Type")).toBe("application/pdf");
    expect(response.headers.get("Content-Disposition")).toBe(
      "inline; filename=\"policy.pdf\"; filename*=UTF-8''policy.pdf",
    );
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    await expect(response.text()).resolves.toBe("actual-body");
  });

  it("forces unsafe MIME types to download even when inline is requested", async () => {
    const request = new Request("http://localhost/api/files/e1?inline=true");
    const response = buildEvidenceFileResponse({
      request,
      evidence: {
        fileName: "script.html",
        mimeType: "text/html",
        sizeBytes: 11,
      },
      data: Buffer.from("<script>1</script>"),
    });

    expect(response.headers.get("Content-Type")).toBe(
      "application/octet-stream",
    );
    expect(response.headers.get("Content-Disposition")).toBe(
      "attachment; filename=\"script.html\"; filename*=UTF-8''script.html",
    );
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    await expect(response.text()).resolves.toBe("<script>1</script>");
  });

  it("keeps inline disposition only for explicitly requested safe types", async () => {
    const inlineRequest = new Request(
      "http://localhost/api/files/e1?inline=true",
    );
    const inlineResponse = buildEvidenceFileResponse({
      request: inlineRequest,
      evidence: {
        fileName: "diagram.png",
        mimeType: "image/png",
        sizeBytes: 4,
      },
      data: Buffer.from("data"),
    });
    expect(inlineResponse.headers.get("Content-Type")).toBe("image/png");
    expect(inlineResponse.headers.get("Content-Disposition")).toBe(
      "inline; filename=\"diagram.png\"; filename*=UTF-8''diagram.png",
    );

    const attachmentRequest = new Request("http://localhost/api/files/e1");
    const attachmentResponse = buildEvidenceFileResponse({
      request: attachmentRequest,
      evidence: {
        fileName: "diagram.png",
        mimeType: "image/png",
        sizeBytes: 4,
      },
      data: Buffer.from("data"),
    });
    expect(attachmentResponse.headers.get("Content-Type")).toBe(
      "application/octet-stream",
    );
    expect(attachmentResponse.headers.get("Content-Disposition")).toBe(
      "attachment; filename=\"diagram.png\"; filename*=UTF-8''diagram.png",
    );
  });
});
