import { describe, expect, it } from "vitest";

import {
  credentialsSchema,
  isPasswordWithinMaxBytes,
  PASSWORD_MAX_BYTES,
  profileUpdateSchema,
  resetPasswordSchema,
  setupAdminSchema,
  userCreateSchema,
} from "@/lib/schemas/auth";

const passwordAtLimit = "a".repeat(PASSWORD_MAX_BYTES);
const passwordOverLimit = "a".repeat(PASSWORD_MAX_BYTES + 1);

describe("password byte-length limits", () => {
  it("accepts 72 ASCII bytes and rejects 73", () => {
    expect(isPasswordWithinMaxBytes(passwordAtLimit)).toBe(true);
    expect(isPasswordWithinMaxBytes(passwordOverLimit)).toBe(false);
    expect(
      credentialsSchema.safeParse({
        email: "user@example.test",
        password: passwordAtLimit,
      }).success,
    ).toBe(true);
    expect(
      credentialsSchema.safeParse({
        email: "user@example.test",
        password: passwordOverLimit,
      }).success,
    ).toBe(false);
  });

  it("counts UTF-8 bytes rather than JavaScript characters", () => {
    expect(isPasswordWithinMaxBytes("é".repeat(36))).toBe(true);
    expect(isPasswordWithinMaxBytes("é".repeat(37))).toBe(false);
  });

  it("enforces the limit on reset, setup, admin-create and profile passwords", () => {
    expect(
      resetPasswordSchema.safeParse({
        password: passwordOverLimit,
        confirmPassword: passwordOverLimit,
      }).success,
    ).toBe(false);
    expect(
      setupAdminSchema.safeParse({
        name: "Admin",
        email: "admin@example.test",
        password: passwordOverLimit,
      }).success,
    ).toBe(false);
    expect(
      userCreateSchema.safeParse({
        name: "User",
        email: "user@example.test",
        password: passwordOverLimit,
        roleId: "role-1",
      }).success,
    ).toBe(false);
    expect(
      profileUpdateSchema.safeParse({
        name: "User",
        email: "user@example.test",
        currentPassword: "current-password",
        newPassword: passwordOverLimit,
        confirmNewPassword: passwordOverLimit,
      }).success,
    ).toBe(false);
    expect(
      profileUpdateSchema.safeParse({
        name: "User",
        email: "user@example.test",
        currentPassword: "current-password",
        newPassword: "",
        confirmNewPassword: "",
      }).success,
    ).toBe(true);
  });
});
