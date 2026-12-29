import { beforeEach, describe, expect, it, vi } from "vitest";

import { PERMISSIONS } from "@/lib/permissions";

const mocks = vi.hoisted(() => ({
  authenticateRequestSafe: vi.fn(),
  getEmailTemplateDefinition: vi.fn(),
}));

vi.mock("@/lib/api-auth", () => ({
  authResultHasPermission: (
    auth: { permissions: string[] },
    permission: string,
  ) => auth.permissions.includes(permission),
}));
vi.mock("@/lib/api-auth-safe", () => ({
  authenticateRequestSafe: mocks.authenticateRequestSafe,
}));
vi.mock("@/lib/settings", () => ({
  getEmailTemplateSettings: vi.fn(async () => ({})),
  getOrganizationSettings: vi.fn(async () => ({
    defaultLocale: "en",
  })),
}));
vi.mock("@/lib/settings/email-templates", () => ({
  getEmailTemplateDefinition: mocks.getEmailTemplateDefinition,
}));
vi.mock("react-email", () => ({ render: vi.fn(async () => "<html></html>") }));
vi.mock("marked", () => ({
  marked: { parse: vi.fn(async () => "<p>body</p>") },
}));
vi.mock("@/emails/dynamic", () => ({ DynamicEmail: vi.fn(() => null) }));

import { GET, POST } from "@/app/api/settings/email-preview/route";

function auth(permissions: string[]) {
  return { userId: "u1", roleId: "r1", permissions, method: "session" };
}

describe("email preview API", () => {
  beforeEach(() => {
    mocks.authenticateRequestSafe.mockReset();
    mocks.getEmailTemplateDefinition.mockReset();
  });

  it("returns JSON 403 without settings:manage", async () => {
    mocks.authenticateRequestSafe.mockResolvedValueOnce(
      auth([PERMISSIONS.VENDORS_VIEW]),
    );
    const response = await GET(
      new Request(
        "http://localhost/api/settings/email-preview?templateType=invite",
      ),
    );
    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({ error: "Forbidden" });
  });

  it("returns JSON 400 for missing or unknown template types", async () => {
    mocks.authenticateRequestSafe.mockResolvedValue(
      auth([PERMISSIONS.SETTINGS_MANAGE]),
    );
    const missing = await GET(
      new Request("http://localhost/api/settings/email-preview"),
    );
    expect(missing.status).toBe(400);
    await expect(missing.json()).resolves.toEqual({
      error: "templateType query param is required",
    });

    mocks.getEmailTemplateDefinition.mockReturnValueOnce(null);
    const unknown = await GET(
      new Request(
        "http://localhost/api/settings/email-preview?templateType=bogus",
      ),
    );
    expect(unknown.status).toBe(400);
    await expect(unknown.json()).resolves.toEqual({
      error: "Unknown template type",
    });
  });

  it("returns JSON 400 for malformed POST bodies", async () => {
    mocks.authenticateRequestSafe.mockResolvedValue(
      auth([PERMISSIONS.SETTINGS_MANAGE]),
    );
    const invalidJson = await POST(
      new Request("http://localhost/api/settings/email-preview", {
        method: "POST",
        body: "not json",
      }),
    );
    expect(invalidJson.status).toBe(400);
    await expect(invalidJson.json()).resolves.toEqual({
      error: "Invalid JSON",
    });

    const invalidTokens = await POST(
      new Request("http://localhost/api/settings/email-preview", {
        method: "POST",
        body: JSON.stringify({ templateType: "invite", tokens: ["bad"] }),
      }),
    );
    expect(invalidTokens.status).toBe(400);
    await expect(invalidTokens.json()).resolves.toEqual({
      error: "Invalid tokens",
    });

    const tooManyTokens = await POST(
      new Request("http://localhost/api/settings/email-preview", {
        method: "POST",
        body: JSON.stringify({
          templateType: "invite",
          tokens: Object.fromEntries(
            Array.from({ length: 51 }, (_, index) => [
              `token${index}`,
              "value",
            ]),
          ),
        }),
      }),
    );
    expect(tooManyTokens.status).toBe(400);
    await expect(tooManyTokens.json()).resolves.toEqual({
      error: "Invalid tokens",
    });

    const oversizedToken = await POST(
      new Request("http://localhost/api/settings/email-preview", {
        method: "POST",
        body: JSON.stringify({
          templateType: "invite",
          tokens: { vendorName: "x".repeat(5001) },
        }),
      }),
    );
    expect(oversizedToken.status).toBe(400);
    await expect(oversizedToken.json()).resolves.toEqual({
      error: "Invalid tokens",
    });
  });
});
