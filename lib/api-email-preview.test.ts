import { beforeEach, describe, expect, it, vi } from "vitest";

import { PERMISSIONS } from "@/lib/permissions";

const mocks = vi.hoisted(() => ({
  authenticateRequestSafe: vi.fn(),
  getEmailTemplateDefinition: vi.fn(),
  getEmailTemplateSettings: vi.fn(),
  getOrganizationSettings: vi.fn(),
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
  getEmailTemplateSettings: mocks.getEmailTemplateSettings,
  getOrganizationSettings: mocks.getOrganizationSettings,
}));
vi.mock("@/lib/settings/email-templates", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/settings/email-templates")
  >("@/lib/settings/email-templates");
  return {
    ...actual,
    getEmailTemplateDefinition: mocks.getEmailTemplateDefinition,
  };
});
vi.mock("react-email", () => ({ render: vi.fn(async () => "<html></html>") }));
vi.mock("marked", () => ({
  marked: { parse: vi.fn(async () => "<p>body</p>") },
}));
vi.mock("@/emails/dynamic", () => ({ DynamicEmail: vi.fn(() => null) }));

import { GET, POST } from "@/app/api/settings/email-preview/route";
import { DynamicEmail } from "@/emails/dynamic";
import { getEmailTemplateDefaults } from "@/lib/settings/email-template-defaults";

function auth(permissions: string[]) {
  return { userId: "u1", roleId: "r1", permissions, method: "session" };
}

describe("email preview API", () => {
  beforeEach(() => {
    mocks.authenticateRequestSafe.mockReset();
    mocks.getEmailTemplateDefinition.mockReset();
    mocks.getEmailTemplateSettings.mockReset();
    mocks.getEmailTemplateSettings.mockResolvedValue(
      getEmailTemplateDefaults("en"),
    );
    mocks.getOrganizationSettings.mockReset();
    mocks.getOrganizationSettings.mockResolvedValue({ defaultLocale: "en" });
    vi.mocked(DynamicEmail).mockClear();
  });

  it("returns JSON 403 for GET and POST without security:manage", async () => {
    for (const permissions of [
      [PERMISSIONS.VENDORS_VIEW],
      [PERMISSIONS.SETTINGS_MANAGE],
    ]) {
      mocks.authenticateRequestSafe.mockResolvedValueOnce(auth(permissions));
      const getResponse = await GET(
        new Request(
          "http://localhost/api/settings/email-preview?templateType=invite",
        ),
      );
      expect(getResponse.status).toBe(403);
      await expect(getResponse.json()).resolves.toEqual({
        error: "Forbidden",
      });

      mocks.authenticateRequestSafe.mockResolvedValueOnce(auth(permissions));
      const postResponse = await POST(
        new Request("http://localhost/api/settings/email-preview", {
          method: "POST",
          body: JSON.stringify({ templateType: "invite" }),
        }),
      );
      expect(postResponse.status).toBe(403);
      await expect(postResponse.json()).resolves.toEqual({
        error: "Forbidden",
      });
    }
  });

  it("returns JSON 400 for missing or unknown template types", async () => {
    mocks.authenticateRequestSafe.mockResolvedValue(
      auth([PERMISSIONS.SECURITY_MANAGE]),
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

  it("localizes unmodified defaults to the organization language while keeping custom templates", async () => {
    mocks.authenticateRequestSafe.mockResolvedValueOnce(
      auth([PERMISSIONS.SECURITY_MANAGE]),
    );
    mocks.getEmailTemplateDefinition.mockReturnValueOnce({
      type: "invite",
      label: "Invite email",
      description: "Invite description",
      subjectField: "inviteSubject",
      bodyField: "inviteBody",
    });
    mocks.getEmailTemplateSettings.mockResolvedValueOnce({
      ...getEmailTemplateDefaults("en"),
      inviteSubject: "Custom subject: {{assessmentTitle}}",
    });
    mocks.getOrganizationSettings.mockResolvedValueOnce({
      defaultLocale: "es",
    });

    const response = await GET(
      new Request(
        "http://localhost/api/settings/email-preview?templateType=invite",
      ),
    );

    expect(response.status).toBe(200);
    expect(DynamicEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        language: "es",
        direction: "ltr",
        heading: "Custom subject: Annual security review",
        body: expect.stringContaining("se te ha pedido completar"),
      }),
    );
  });

  it("renders a POST preview for security:manage", async () => {
    mocks.authenticateRequestSafe.mockResolvedValueOnce(
      auth([PERMISSIONS.SECURITY_MANAGE]),
    );
    mocks.getEmailTemplateDefinition.mockReturnValueOnce({
      type: "invite",
      label: "Invite email",
      description: "Invite description",
      subjectField: "inviteSubject",
      bodyField: "inviteBody",
    });

    const response = await POST(
      new Request("http://localhost/api/settings/email-preview", {
        method: "POST",
        body: JSON.stringify({
          templateType: "invite",
          tokens: { vendorName: "Custom Vendor" },
        }),
      }),
    );

    expect(response.status).toBe(200);
    expect(DynamicEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        body: expect.stringContaining("Custom Vendor"),
      }),
    );
  });

  it("returns JSON 400 for malformed POST bodies", async () => {
    mocks.authenticateRequestSafe.mockResolvedValue(
      auth([PERMISSIONS.SECURITY_MANAGE]),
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
