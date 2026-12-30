import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  consumeResetToken,
  createPasswordResetToken,
  createUser,
  deleteUser,
  findUserByEmail,
  findValidResetToken,
  resetPasswordUsingToken,
  verifyUserCredentials,
} from "@/lib/db/users";
import { ensureSystemRoles, getRoleByName } from "@/lib/db/roles";
import { SYSTEM_ROLE_NAMES } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

const TEST_EMAIL = "p55-reset@example.test";

let testUserId = "";

async function cleanup() {
  const user = await findUserByEmail(TEST_EMAIL);
  if (user) {
    await prisma.passwordResetToken.deleteMany({
      where: { userId: user.id },
    });
    await deleteUser(user.id);
  }
}

beforeAll(async () => {
  await cleanup();
  await ensureSystemRoles();
  const viewerRole = await getRoleByName(SYSTEM_ROLE_NAMES.VIEWER);
  if (!viewerRole) throw new Error("viewer role missing");

  const user = await createUser({
    name: "P55 Reset",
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

describe("password reset tokens (integration)", () => {
  it("creates, validates, and consumes a reset token", async () => {
    const rawToken = await createPasswordResetToken(testUserId);
    expect(rawToken.length).toBeGreaterThan(0);

    const validUser = await findValidResetToken(rawToken);
    expect(validUser).not.toBeNull();
    expect(validUser?.id).toBe(testUserId);

    const userId = await consumeResetToken(rawToken);
    expect(userId).toBe(testUserId);

    // Already-used token is rejected.
    expect(await consumeResetToken(rawToken)).toBeNull();
    expect(await findValidResetToken(rawToken)).toBeNull();
  });

  it("stores only a bcrypt hash of the reset secret", async () => {
    const rawToken = await createPasswordResetToken(testUserId);
    const [recordId, secret] = rawToken.split(".");
    const record = await prisma.passwordResetToken.findUniqueOrThrow({
      where: { id: recordId },
    });

    expect(record.tokenHash).toMatch(/^\$2[aby]\$/);
    expect(record.tokenHash).not.toBe(secret);
    expect(record.tokenHash).not.toContain(secret);
  });

  it("rejects a valid id paired with the wrong secret", async () => {
    const rawToken = await createPasswordResetToken(testUserId);
    const [recordId] = rawToken.split(".");

    expect(await findValidResetToken(`${recordId}.wrong-secret`)).toBeNull();
    expect(await consumeResetToken(`${recordId}.wrong-secret`)).toBeNull();
  });

  it("rejects an invalid token", async () => {
    expect(await findValidResetToken("not-a-real-token")).toBeNull();
    expect(await consumeResetToken("not-a-real-token")).toBeNull();
  });

  it("resets the password and consumes the token atomically", async () => {
    const rawToken = await createPasswordResetToken(testUserId);
    const newPassword = "new-correct-horse-battery-staple";

    expect(await verifyUserCredentials(TEST_EMAIL, newPassword)).toBeNull();
    expect(await resetPasswordUsingToken(rawToken, newPassword)).toBe(
      testUserId,
    );
    expect(await resetPasswordUsingToken(rawToken, newPassword)).toBeNull();
    expect(await verifyUserCredentials(TEST_EMAIL, newPassword)).not.toBeNull();
  });

  it("retires an older token when a new one is issued", async () => {
    const firstToken = await createPasswordResetToken(testUserId);
    const secondToken = await createPasswordResetToken(testUserId);

    expect(await findValidResetToken(firstToken)).toBeNull();
    expect(await consumeResetToken(firstToken)).toBeNull();
    expect(await findValidResetToken(secondToken)).not.toBeNull();
    expect(await consumeResetToken(secondToken)).toBe(testUserId);
  });

  it("leaves only one usable token after concurrent issuance", async () => {
    const issuedTokens = await Promise.all([
      createPasswordResetToken(testUserId),
      createPasswordResetToken(testUserId),
      createPasswordResetToken(testUserId),
    ]);

    const validTokens: string[] = [];
    for (const token of issuedTokens) {
      if (await findValidResetToken(token)) {
        validTokens.push(token);
      }
    }
    expect(validTokens).toHaveLength(1);
    expect(
      await prisma.passwordResetToken.count({
        where: { userId: testUserId, used: false },
      }),
    ).toBe(1);
    expect(await consumeResetToken(validTokens[0]!)).toBe(testUserId);
  });
});
