import bcrypt from "bcryptjs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { Prisma } from "../../prisma/generated/prisma/client";
import {
  createUser,
  getUserPasswordHash,
  listStaffAccounts,
  updateUserDisplayName,
  updateUserProfileDetails,
  verifyUserCredentials,
} from "@/lib/db/users";
import { ensureSystemRoles, getRoleByName } from "@/lib/db/roles";
import { SYSTEM_ROLE_NAMES } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

const testEmail = "phase0-integration@example.test";
const localEmail = "staff-local@example.test";
const ssoEmail = "staff-sso@example.test";
const legacyEmail = "staff-legacy-long-password@example.test";

async function cleanupStaff() {
  await prisma.user.deleteMany({
    where: {
      email: { in: [testEmail, localEmail, ssoEmail, legacyEmail] },
    },
  });
}

beforeAll(cleanupStaff);

afterAll(async () => {
  await cleanupStaff();
  await prisma.$disconnect();
});

describe("user credentials (integration)", () => {
  it("creates a user and verifies correct and incorrect passwords", async () => {
    await ensureSystemRoles();
    const adminRole = await getRoleByName(SYSTEM_ROLE_NAMES.ADMIN);
    if (!adminRole) throw new Error("admin role not found");

    const created = await createUser({
      name: "Phase 0 Tester",
      email: testEmail,
      password: "correct-horse-battery",
      roleId: adminRole.id,
    });
    expect(created.email).toBe(testEmail);
    expect(created.passwordHash).not.toBe("correct-horse-battery");

    const found = await prisma.user.findUnique({
      where: { email: testEmail },
    });
    expect(found).not.toBeNull();
    expect(found?.id).toBe(created.id);

    const valid = await verifyUserCredentials(
      testEmail,
      "correct-horse-battery",
    );
    expect(valid?.id).toBe(created.id);

    const invalid = await verifyUserCredentials(testEmail, "wrong-password");
    expect(invalid).toBeNull();
  });

  it("still verifies a pre-existing password hash created from more than 72 UTF-8 bytes", async () => {
    await ensureSystemRoles();
    const viewerRole = await getRoleByName(SYSTEM_ROLE_NAMES.VIEWER);
    if (!viewerRole) throw new Error("viewer role not found");
    const legacyPassword = "é".repeat(40);
    expect(new TextEncoder().encode(legacyPassword).length).toBeGreaterThan(72);
    const legacyUser = await prisma.user.create({
      data: {
        name: "Legacy Long Password",
        email: legacyEmail,
        passwordHash: await bcrypt.hash(legacyPassword, 4),
        roleId: viewerRole.id,
      },
    });

    const valid = await verifyUserCredentials(legacyEmail, legacyPassword);
    expect(valid?.id).toBe(legacyUser.id);
    await expect(
      verifyUserCredentials(legacyEmail, "x".repeat(80)),
    ).resolves.toBeNull();
  });
});

describe("profile update safety (integration)", () => {
  it("reports missing users instead of throwing for profile updates", async () => {
    expect(
      await updateUserProfileDetails({
        userId: "missing-profile-user",
        name: "Updated",
      }),
    ).toBe(false);
    expect(
      await updateUserProfileDetails({
        userId: "missing-profile-user",
        newPassword: "new-valid-password-123",
      }),
    ).toBe(false);
    expect(await updateUserDisplayName("missing-profile-user", "Updated")).toBe(
      false,
    );
  });
});

describe("profile email updates (integration)", () => {
  it("serializes concurrent profile email updates and lets only one claim an address", async () => {
    await ensureSystemRoles();
    const viewerRole = await getRoleByName(SYSTEM_ROLE_NAMES.VIEWER);
    if (!viewerRole) throw new Error("viewer role not found");
    const suffix = Date.now();
    const emailA = `profile-race-a-${suffix}@example.test`;
    const emailB = `profile-race-b-${suffix}@example.test`;
    const targetEmail = `profile-race-target-${suffix}@example.test`;
    const userA = await createUser({
      name: "Profile Race A",
      email: emailA,
      password: "correct-horse-battery",
      roleId: viewerRole.id,
    });
    const userB = await createUser({
      name: "Profile Race B",
      email: emailB,
      password: "correct-horse-battery",
      roleId: viewerRole.id,
    });

    try {
      const results = await Promise.allSettled([
        updateUserProfileDetails({ userId: userA.id, email: targetEmail }),
        updateUserProfileDetails({ userId: userB.id, email: targetEmail }),
      ]);
      expect(
        results.filter((result) => result.status === "fulfilled"),
      ).toHaveLength(1);
      const rejected = results.filter(
        (result): result is PromiseRejectedResult =>
          result.status === "rejected",
      );
      expect(rejected).toHaveLength(1);
      expect(
        rejected[0]?.reason instanceof Prisma.PrismaClientKnownRequestError &&
          rejected[0].reason.code === "P2002",
      ).toBe(true);
      expect(await prisma.user.count({ where: { email: targetEmail } })).toBe(
        1,
      );
    } finally {
      await prisma.user.deleteMany({
        where: { email: { in: [emailA, emailB, targetEmail] } },
      });
    }
  });
});

describe("listStaffAccounts (integration)", () => {
  it("flags SSO vs local accounts and exposes the role name", async () => {
    await ensureSystemRoles();
    const reviewerRole = await getRoleByName(SYSTEM_ROLE_NAMES.REVIEWER);
    if (!reviewerRole) throw new Error("reviewer role not found");

    const localUser = await createUser({
      name: "Local Staff",
      email: localEmail,
      password: "correct-horse-battery",
      roleId: reviewerRole.id,
    });

    const ssoUser = await prisma.user.create({
      data: {
        name: "SSO Staff",
        email: ssoEmail,
        passwordHash: "",
        roleId: reviewerRole.id,
        ssoIdentities: {
          create: { provider: "oidc", providerId: "sso-staff-123" },
        },
      },
    });

    const accounts = await listStaffAccounts();
    const local = accounts.find((account) => account.id === localUser.id);
    const sso = accounts.find((account) => account.id === ssoUser.id);

    expect(local?.hasLocalPassword).toBe(true);
    expect(local?.isSsoUser).toBe(false);
    expect(local?.roleName).toBe(SYSTEM_ROLE_NAMES.REVIEWER);

    expect(sso?.hasLocalPassword).toBe(false);
    expect(sso?.isSsoUser).toBe(true);
    expect(await getUserPasswordHash(localUser.id)).not.toBe("");
    expect(await getUserPasswordHash(ssoUser.id)).toBe("");
    expect(await getUserPasswordHash("missing-user-id")).toBeUndefined();
  });
});
