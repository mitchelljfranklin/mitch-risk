import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  generateFindingsReportPdf: vi.fn(),
}));

vi.mock("@/lib/pdf/route", () => ({
  servePdfReport: vi.fn(
    async (
      request: Request,
      options: {
        validate?: (request: Request) => Response | null;
        generate: (auth: { permissions: string[] }) => Promise<Buffer | null>;
      },
    ) => {
      const validationError = options.validate?.(request);
      if (validationError) return validationError;
      await options.generate({ permissions: ["assessments:view"] });
      return new Response(new Uint8Array([1]), { status: 200 });
    },
  ),
}));

vi.mock("@/lib/findings-report", () => ({
  generateFindingsReportPdf: mocks.generateFindingsReportPdf,
}));

import { GET } from "@/app/api/reports/risk-register/route";

beforeEach(() => {
  mocks.generateFindingsReportPdf.mockReset();
  mocks.generateFindingsReportPdf.mockResolvedValue(Buffer.from([1]));
});

describe("GET /api/reports/risk-register", () => {
  it("honors vendorId filters for assessments:view callers without vendors:view", async () => {
    const response = await GET(
      new Request(
        "http://localhost/api/reports/risk-register?status=OPEN&vendorId=vendor-1",
      ),
    );

    expect(response.status).toBe(200);
    expect(mocks.generateFindingsReportPdf).toHaveBeenCalledWith({
      status: "OPEN",
      severity: undefined,
      vendorId: "vendor-1",
    });
  });
});
