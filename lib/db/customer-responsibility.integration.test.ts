import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createVendor } from "@/lib/db/vendors";
import { ensureSystemRoles, getRoleByName } from "@/lib/db/roles";
import { createUser } from "@/lib/db/users";
import {
  listActionsByVendor,
  listAllResponsibilityActions,
} from "@/lib/db/customer-responsibility";
import { SYSTEM_ROLE_NAMES } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

const VENDOR_NAME = "P77 Responsibility Vendor";
const USER_EMAIL = "p77-responsibility-owner@example.test";

async function cleanup() {
  await prisma.attachment.deleteMany({
    where: { storageKey: "mitch-risk/test/register-evidence.pdf" },
  });
  await prisma.vendor.deleteMany({ where: { name: VENDOR_NAME } });
  await prisma.user.deleteMany({ where: { email: USER_EMAIL } });
}

beforeAll(async () => {
  await cleanup();
  await ensureSystemRoles();
});

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("customer responsibility assignee projections", () => {
  it("maps assignedTo relations to assignedToName for vendor and register queries", async () => {
    const role = await getRoleByName(SYSTEM_ROLE_NAMES.REVIEWER);
    if (!role) throw new Error("reviewer role missing");
    const owner = await createUser({
      name: "P77 Owner",
      email: USER_EMAIL,
      password: "correct-horse-battery-staple",
      roleId: role.id,
    });
    const vendor = await createVendor({
      name: VENDOR_NAME,
      contactName: "",
      contactEmail: "responsibility-owner@example.test",
      tier: "",
      website: "",
      notes: "",
    });
    await prisma.customerResponsibilityAction.createMany({
      data: [
        {
          vendorId: vendor.id,
          controlCode: "CC6.1",
          frameworkName: "SOC 2",
          controlTitle: "Logical access",
          assignedToId: owner.id,
        },
        {
          vendorId: vendor.id,
          controlCode: "CC7.2",
          frameworkName: "SOC 2",
          controlTitle: "Monitoring",
        },
      ],
    });
    const actionWithEvidence =
      await prisma.customerResponsibilityAction.findFirstOrThrow({
        where: { vendorId: vendor.id, controlCode: "CC6.1" },
        select: { id: true },
      });
    await prisma.attachment.create({
      data: {
        entityType: "CustomerResponsibilityAction",
        entityId: actionWithEvidence.id,
        fileName: "register-evidence.pdf",
        storageKey: "mitch-risk/test/register-evidence.pdf",
        mimeType: "application/pdf",
        sizeBytes: 12,
      },
    });

    const vendorActions = await listActionsByVendor(vendor.id);
    expect(vendorActions.map((action) => action.assignedToName)).toEqual([
      "P77 Owner",
      null,
    ]);

    const registerActions = await listAllResponsibilityActions(vendor.id);
    expect(registerActions.map((action) => action.vendorName)).toEqual([
      VENDOR_NAME,
      VENDOR_NAME,
    ]);
    expect(registerActions.map((action) => action.assignedToName)).toEqual([
      "P77 Owner",
      null,
    ]);
    expect(registerActions.map((action) => action.evidenceCount)).toEqual([
      1, 0,
    ]);
    expect(
      registerActions.every((action) => action.updatedAt instanceof Date),
    ).toBe(true);
  });
});
