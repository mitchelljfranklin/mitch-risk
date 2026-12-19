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
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    await expect(response.text()).resolves.toBe("actual-body");
  });
});
