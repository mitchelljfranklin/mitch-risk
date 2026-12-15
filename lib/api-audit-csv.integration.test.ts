import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api-auth", () => ({
  authenticateRequest: vi.fn(async () => ({
    userId: null,
    roleId: null,
    permissions: ["audit:view"],
    method: "apikey",
    apiKeyId: "test-api-key",
  })),
  authResultHasPermission: (
    auth: { permissions: string[] },
    permission: string,
  ) => auth.permissions.includes(permission),
}));

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: (name: string) =>
      name === "NEXT_LOCALE" ? { value: "de" } : undefined,
  })),
  headers: vi.fn(async () => new Headers({ "accept-language": "de-DE" })),
}));

import { GET } from "@/app/api/v1/audit/route";
import { logAudit } from "@/lib/db/audit";
import { prisma } from "@/lib/prisma";

const ENTITY_ID = "e2e-audit-csv-english";

afterAll(async () => {
  await prisma.auditLog.deleteMany({
    where: { action: "LOGIN", entityId: ENTITY_ID },
  });
  await prisma.$disconnect();
});

describe("API audit CSV language", () => {
  it("uses English headers and labels even when the request is German", async () => {
    await logAudit(null, "LOGIN", "User", ENTITY_ID, {
      provider: "credentials",
    });

    const response = await GET(
      new Request("http://localhost/api/v1/audit?format=csv"),
    );

    expect(response.status).toBe(200);
    const body = await response.text();
    const [header, row] = body.replace(/^\uFEFF/, "").split("\n");
    expect(header).toBe('"Date","User","Action","Entity","Details","Client"');
    expect(row).toContain('"Login"');
    expect(row).toContain('"Provider: credentials"');
    expect(body).not.toContain("Datum");
  });
});
