import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { ensureSystemRoles, getRoleByName } from "@/lib/db/roles";
import {
  createPasswordResetToken,
  createUser,
  deleteUser,
  findUserByEmail,
  findValidResetToken,
  resetUserPassword,
  revokeUserSession,
  rotateUserSessionVersion,
  toggleUserDisabled,
  verifyUserCredentials,
} from "@/lib/db/users";
import { SYSTEM_ROLE_NAMES } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

const TEST_EMAIL = "session-revocation@example.test";

let testUserId = "";

async function cleanup() {
  const user = await findUserByEmail(TEST_EMAIL);
  if (user) {
    await prisma.passwordResetToken.deleteMany({ where: { userId: user.id } });
    await deleteUser(user.id);
  }
}

beforeAll(async () => {
  await cleanup();
  await ensureSystemRoles();
  const viewerRole = await getRoleByName(SYSTEM_ROLE_NAMES.VIEWER);
  if (!viewerRole) throw new Error("viewer role missing");

  const user = await createUser({
    name: "Session Revocation",
    email: TEST_EMAIL,
    password: "correct-horse-battery-staple",
    roleId: viewerRole.id,
  });
  testUserId = user.id;
});

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

async function readSessionVersion(): Promise<number> {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: testUserId },
    select: { sessionVersion: true },
  });
  return user.sessionVersion;
}

describe("session and reset-token revocation (integration)", () => {
  it("bumps the session generation and retires reset links on password change", async () => {
    await prisma.passwordResetToken.deleteMany({
      where: { userId: testUserId },
    });
    const outstandingToken = await createPasswordResetToken(testUserId);
    const before = await readSessionVersion();

    await resetUserPassword(testUserId, "a-brand-new-long-password");

    expect(await readSessionVersion()).toBe(before + 1);
    expect(await findValidResetToken(outstandingToken)).toBeNull();

    const valid = await verifyUserCredentials(
      TEST_EMAIL,
      "a-brand-new-long-password",
    );
    expect(valid?.id).toBe(testUserId);
  });

  it("rotates the session generation on every new login", async () => {
    const before = await readSessionVersion();
    const first = await rotateUserSessionVersion(testUserId);
    const second = await rotateUserSessionVersion(testUserId);
    expect(first).toBe(before + 1);
    expect(second).toBe(before + 2);
    expect(await readSessionVersion()).toBe(second);
  });

  it("revokes only the matching session generation on sign-out", async () => {
    const before = await readSessionVersion();

    await expect(revokeUserSession(testUserId, before)).resolves.toBe(true);
    expect(await readSessionVersion()).toBe(before + 1);
    await expect(revokeUserSession(testUserId, before)).resolves.toBe(false);
    await expect(
      revokeUserSession("missing-session-user", before + 1),
    ).resolves.toBe(false);
  });

  it("bumps the session generation and retires reset links when disabled", async () => {
    const outstandingToken = await createPasswordResetToken(testUserId);
    const before = await readSessionVersion();

    await toggleUserDisabled(testUserId, true);

    expect(await readSessionVersion()).toBe(before + 1);
    expect(await findValidResetToken(outstandingToken)).toBeNull();

    await toggleUserDisabled(testUserId, false);
    expect(await readSessionVersion()).toBe(before + 1);
  });
});
