/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it, vi } from "vitest";

import { Prisma } from "../prisma/generated/prisma/client";
import { PERMISSIONS } from "@/lib/permissions";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/api-auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api-auth")>();
  return { ...actual, authenticateRequest: vi.fn() };
});
vi.mock("@/lib/api-audit", () => ({ logApiAudit: vi.fn() }));
vi.mock("@/lib/db/vendors", () => ({ createVendor: vi.fn() }));
vi.mock("@/lib/db/users", () => ({
  getAssignableUser: vi.fn(async (id: string) => ({ id })),
}));

import { type AuthResult, authenticateRequest } from "@/lib/api-auth";
import { POST } from "@/app/api/v1/vendors/import/route";
import { createVendor } from "@/lib/db/vendors";
import { getAssignableUser } from "@/lib/db/users";
import { logApiAudit } from "@/lib/api-audit";

const mockedAuth = vi.mocked(authenticateRequest);
const mockedCreateVendor = vi.mocked(createVendor);
const mockedGetAssignableUser = vi.mocked(getAssignableUser);
const mockedLogApiAudit = vi.mocked(logApiAudit);

function auth(permissions: string[]): AuthResult {
  return { userId: "user-1", roleId: "role-1", permissions, method: "session" };
}

describe("POST /v1/vendors/import", () => {
  it("returns 403 without vendors:create", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.VENDORS_VIEW]));
    const response = await POST(
      new Request("http://localhost/api/v1/vendors/import", {
        method: "POST",
        body: JSON.stringify({ name: "Acme", contactEmail: "a@example.test" }),
      }),
    );
    expect(response.status).toBe(403);
  });

  it("forwards ownerId and returns the created vendor", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.VENDORS_CREATE]));
    mockedCreateVendor.mockResolvedValueOnce({
      id: "v1",
      name: "Acme",
      externalId: "EXT-1",
      ownerId: "owner-1",
    } as any);

    const response = await POST(
      new Request("http://localhost/api/v1/vendors/import", {
        method: "POST",
        body: JSON.stringify({
          name: "Acme",
          contactEmail: "a@example.test",
          ownerId: "owner-1",
        }),
      }),
    );

    expect(response.status).toBe(201);
    expect(mockedCreateVendor).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Acme", ownerId: "owner-1" }),
    );
    expect(mockedLogApiAudit).toHaveBeenCalledWith(
      expect.anything(),
      "IMPORT_VENDOR",
      "Vendor",
      "v1",
      { externalId: "EXT-1" },
    );
  });

  it("rejects a disabled or missing owner before creating the vendor", async () => {
    mockedGetAssignableUser.mockResolvedValueOnce(null);
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.VENDORS_CREATE]));

    const response = await POST(
      new Request("http://localhost/api/v1/vendors/import", {
        method: "POST",
        body: JSON.stringify({
          name: "Acme",
          contactEmail: "a@example.test",
          ownerId: "disabled-owner",
        }),
      }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Owner not found." });
    expect(mockedCreateVendor).not.toHaveBeenCalled();
  });

  it("maps a missing owner foreign key error to 400", async () => {
    mockedAuth.mockResolvedValueOnce(auth([PERMISSIONS.VENDORS_CREATE]));
    mockedCreateVendor.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError(
        "Foreign key constraint failed",
        {
          code: "P2003",
          clientVersion: "test",
        },
      ),
    );

    const response = await POST(
      new Request("http://localhost/api/v1/vendors/import", {
        method: "POST",
        body: JSON.stringify({
          name: "Acme",
          contactEmail: "a@example.test",
          ownerId: "missing-owner",
        }),
      }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Owner not found." });
  });
});
