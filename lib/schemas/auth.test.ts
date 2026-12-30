import { describe, expect, it } from "vitest";

import {
  credentialsSchema,
  isPasswordWithinMaxBytes,
  PASSWORD_MAX_BYTES,
  profileNameSchema,
  profileUpdateSchema,
  resetPasswordSchema,
  setupAdminSchema,
  userCreateSchema,
} from "@/lib/schemas/auth";

const passwordAtLimit = "a".repeat(PASSWORD_MAX_BYTES);
const passwordOverLimit = "a".repeat(PASSWORD_MAX_BYTES + 1);

describe("password byte-length limits", () => {
  it("accepts 72 ASCII bytes and rejects 73 for new passwords", () => {
    expect(isPasswordWithinMaxBytes(passwordAtLimit)).toBe(true);
    expect(isPasswordWithinMaxBytes(passwordOverLimit)).toBe(false);
    expect(
      credentialsSchema.safeParse({
        email: "user@example.test",
        password: passwordAtLimit,
      }).success,
    ).toBe(true);
  });

  it("allows legacy over-limit login and current-password verification", () => {
    expect(
      credentialsSchema.safeParse({
        email: "user@example.test",
        password: passwordOverLimit,
      }).success,
    ).toBe(true);
    expect(
      profileUpdateSchema.safeParse({
        name: "Legacy User",
        email: "legacy@example.test",
        currentPassword: passwordOverLimit,
        newPassword: "",
        confirmNewPassword: "",
      }).success,
    ).toBe(true);
    expect(
      profileUpdateSchema.safeParse({
        name: "Legacy User",
        email: "legacy@example.test",
        currentPassword: passwordOverLimit,
        newPassword: "new-valid-password-123",
        confirmNewPassword: "new-valid-password-123",
      }).success,
    ).toBe(true);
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

  it("trims user names and emails and rejects blank or oversized names", () => {
    const parsed = userCreateSchema.safeParse({
      name: "  Ada Lovelace  ",
      email: "  ada@example.test  ",
      password: "valid-password-12345",
      roleId: "role-1",
    });
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.name).toBe("Ada Lovelace");
    expect(parsed.success && parsed.data.email).toBe("ada@example.test");
    expect(
      setupAdminSchema.safeParse({
        name: "   ",
        email: "admin@example.test",
        password: "valid-password-12345",
      }).success,
    ).toBe(false);
    expect(profileNameSchema.safeParse({ name: "x".repeat(201) }).success).toBe(
      false,
    );
  });
});
