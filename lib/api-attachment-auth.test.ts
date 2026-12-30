import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const authState = vi.hoisted(() => ({
  permissions: [] as string[],
}));

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));

vi.mock("@/lib/api-auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api-auth")>();
  return {
    ...actual,
    authenticateRequest: vi.fn(async () => ({
      userId: "attachment-actor",
      roleId: "attachment-role",
      permissions: authState.permissions,
      method: "session",
      apiKeyId: null,
    })),
  };
});

vi.mock("@/lib/storage", () => ({
  storage: {
    read: vi.fn(async () => Buffer.from("attachment-body")),
  },
}));

import { prisma } from "@/lib/prisma";
import { PERMISSIONS } from "@/lib/permissions";
import { GET } from "@/app/api/attachments/[attachmentId]/route";
import { authenticateRequest } from "@/lib/api-auth";
import { RateLimitedError } from "@/lib/api-errors";

const mockedAuth = vi.mocked(authenticateRequest);

const PREFIX = "attachment-auth-test";
let trustDocumentId = "";
let vendorAttachmentId = "";
let unknownAttachmentId = "";

async function createAttachment(entityType: string): Promise<string> {
  const attachment = await prisma.attachment.create({
    data: {
      entityType,
      entityId: `${PREFIX}-entity`,
      fileName: `${entityType}.txt`,
      storageKey: `${PREFIX}/${entityType}.txt`,
      mimeType: "text/plain",
      sizeBytes: 15,
    },
  });
  return attachment.id;
}

async function requestAttachment(attachmentId: string): Promise<Response> {
  return GET(new Request(`http://localhost/api/attachments/${attachmentId}`), {
    params: Promise.resolve({ attachmentId }),
  });
}

beforeAll(async () => {
  trustDocumentId = await createAttachment("TrustCenterDocument");
  vendorAttachmentId = await createAttachment("Vendor");
  unknownAttachmentId = await createAttachment("UnknownEntity");
});

afterAll(async () => {
  await prisma.attachment.deleteMany({
    where: {
      id: {
        in: [trustDocumentId, vendorAttachmentId, unknownAttachmentId],
      },
    },
  });
  await prisma.$disconnect();
});

describe("attachment entity authorization", () => {
  it("denies a vendor viewer access to a trust-center document", async () => {
    authState.permissions = [PERMISSIONS.VENDORS_VIEW];
    const response = await requestAttachment(trustDocumentId);
    expect(response.status).toBe(404);
  });

  it("allows a trust-center manager access to a trust-center document", async () => {
    authState.permissions = [PERMISSIONS.TRUSTCENTER_MANAGE];
    const response = await requestAttachment(trustDocumentId);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("attachment-body");
  });

  it("allows a vendor viewer access to a vendor attachment", async () => {
    authState.permissions = [PERMISSIONS.VENDORS_VIEW];
    const response = await requestAttachment(vendorAttachmentId);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toBe(
      "attachment; filename=\"Vendor.txt\"; filename*=UTF-8''Vendor.txt",
    );
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("vary")).toBe("Authorization, Cookie");
  });

  it("allows a vendor editor without view permission to download a vendor attachment", async () => {
    authState.permissions = [PERMISSIONS.VENDORS_EDIT];
    const response = await requestAttachment(vendorAttachmentId);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("attachment-body");
  });

  it("denies a trust-center manager access to a vendor attachment", async () => {
    authState.permissions = [PERMISSIONS.TRUSTCENTER_MANAGE];
    const response = await requestAttachment(vendorAttachmentId);
    expect(response.status).toBe(404);
  });

  it("denies a vendor editor without view permission access to a trust-center document", async () => {
    authState.permissions = [PERMISSIONS.VENDORS_EDIT];
    const response = await requestAttachment(trustDocumentId);
    expect(response.status).toBe(404);
  });

  it("denies unknown attachment entity types", async () => {
    authState.permissions = [
      PERMISSIONS.VENDORS_VIEW,
      PERMISSIONS.TRUSTCENTER_MANAGE,
    ];
    const response = await requestAttachment(unknownAttachmentId);
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({
      error: "Attachment not found",
    });
  });

  it("returns 429 when the request is rate limited", async () => {
    authState.permissions = [PERMISSIONS.VENDORS_VIEW];
    mockedAuth.mockRejectedValueOnce(new RateLimitedError());
    const response = await requestAttachment(vendorAttachmentId);
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("60");
  });
});
