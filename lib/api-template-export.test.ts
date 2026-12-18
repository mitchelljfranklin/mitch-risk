import { beforeEach, describe, expect, it, vi } from "vitest";

import { PERMISSIONS } from "@/lib/permissions";

const mocks = vi.hoisted(() => ({
  authenticateRequestSafe: vi.fn(),
  getTemplateForBuilder: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/api-auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api-auth")>();
  return {
    ...actual,
    authenticateRequest: vi.fn(),
  };
});
vi.mock("@/lib/api-auth-safe", () => ({
  authenticateRequestSafe: mocks.authenticateRequestSafe,
}));
vi.mock("@/lib/db/templates", () => ({
  getTemplateForBuilder: mocks.getTemplateForBuilder,
}));

import { GET } from "@/app/api/templates/[templateId]/export/route";

describe("GET /api/templates/{templateId}/export", () => {
  beforeEach(() => {
    mocks.authenticateRequestSafe.mockReset();
    mocks.getTemplateForBuilder.mockReset();
  });

  it("exports question ids for conditional logic round-trips and encodes filenames", async () => {
    mocks.authenticateRequestSafe.mockResolvedValueOnce({
      userId: "u1",
      roleId: "r1",
      permissions: [PERMISSIONS.TEMPLATES_VIEW],
      method: "session",
    });
    mocks.getTemplateForBuilder.mockResolvedValueOnce({
      name: 'Tëst / "Template"',
      description: null,
      sections: [
        {
          title: "Section",
          questions: [
            {
              id: "q1",
              text: "Question?",
              helpText: null,
              type: "YES_NO",
              riskWeight: "HIGH",
              required: true,
              options: null,
              expectedAnswer: null,
              conditionalLogic: null,
              controls: [],
            },
          ],
        },
      ],
    });

    const response = await GET(
      new Request("http://localhost/api/templates/t1/export"),
      { params: Promise.resolve({ templateId: "t1" }) },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Disposition")).toBe(
      `attachment; filename="T_st____Template_.json"; filename*=UTF-8''${encodeURIComponent('Tëst / "Template".json')}`,
    );
    const body = await response.json();
    expect(body.sections[0].questions[0].id).toBe("q1");
  });

  it("returns a JSON error envelope when not found", async () => {
    mocks.authenticateRequestSafe.mockResolvedValueOnce({
      userId: "u1",
      roleId: "r1",
      permissions: [PERMISSIONS.TEMPLATES_VIEW],
      method: "session",
    });
    mocks.getTemplateForBuilder.mockResolvedValueOnce(null);
    const response = await GET(
      new Request("http://localhost/api/templates/missing/export"),
      { params: Promise.resolve({ templateId: "missing" }) },
    );
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "Not found" });
  });
});
