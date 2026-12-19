import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/api-auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api-auth")>();
  return {
    ...actual,
    authenticateRequest: vi.fn(async () => ({
      userId: null,
      roleId: null,
      permissions: ["vendors:edit"],
      method: "apikey",
      apiKeyId: "test-api-key",
    })),
  };
});

import { PUT } from "@/app/api/v1/vendors/[vendorId]/route";
import { createVendor } from "@/lib/db/vendors";
import { AUDIT_ACTIONS } from "@/lib/db/audit";
import { prisma } from "@/lib/prisma";

const VENDOR_NAME = "P18 API Audit Vendor";
let vendorId = "";

beforeAll(async () => {
  const vendor = await createVendor({
    name: VENDOR_NAME,
    contactName: "",
    contactEmail: "api-audit@example.test",
    tier: "",
    website: "",
    notes: "",
  });
  vendorId = vendor.id;
});

afterAll(async () => {
  if (vendorId) {
    await prisma.auditLog.deleteMany({
      where: { action: AUDIT_ACTIONS.UPDATE_VENDOR, entityId: vendorId },
    });
    await prisma.vendor.deleteMany({ where: { id: vendorId } });
  }
  await prisma.$disconnect();
});

describe("API audit attribution (integration)", () => {
  it("records the API key id and via=api for a v1 write", async () => {
    const response = await PUT(
      new Request(`http://localhost/api/v1/vendors/${vendorId}`, {
        method: "PUT",
        body: JSON.stringify({ name: `${VENDOR_NAME} Updated` }),
      }),
      { params: Promise.resolve({ vendorId }) },
    );

    expect(response.status).toBe(200);

    const audit = await prisma.auditLog.findFirst({
      where: {
        action: AUDIT_ACTIONS.UPDATE_VENDOR,
        entityId: vendorId,
      },
      orderBy: { createdAt: "desc" },
    });

    expect(audit).not.toBeNull();
    expect(audit?.userId).toBeNull();
    expect(audit?.meta).toEqual({
      via: "api",
      apiKeyId: "test-api-key",
      changes: ["name"],
      values: {
        name: {
          from: VENDOR_NAME,
          to: `${VENDOR_NAME} Updated`,
        },
      },
    });
  });
});
