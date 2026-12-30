import { createHash, randomBytes } from "node:crypto";

import { decryptSecret, encryptSecret, isEncryptedPayload } from "@/lib/crypto";

const ACCESS_TOKEN_BYTES = 32;
const DEFAULT_TOKEN_TTL_DAYS = 30;

export function generateAccessToken(): string {
  return randomBytes(ACCESS_TOKEN_BYTES).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function encryptAccessToken(token: string): string {
  return encryptSecret(token);
}

export function decryptAccessToken(
  value: string | null | undefined,
): string | null {
  if (!value) {
    return null;
  }
  if (!isEncryptedPayload(value)) {
    return value;
  }
  try {
    return decryptSecret(value);
  } catch {
    console.error(
      "[tokens] Portal access token could not be decrypted; it may have been encrypted with a different APP_ENCRYPTION_KEY. Regenerate the portal link.",
    );
    return null;
  }
}

export function expiryFromNow(
  days: number = DEFAULT_TOKEN_TTL_DAYS,
  now: Date = new Date(),
): Date {
  const expiry = new Date(now);
  expiry.setDate(expiry.getDate() + days);
  return expiry;
}

export function isTokenExpired(
  tokenExpiresAt: Date | null,
  nowMs: number = Date.now(),
): boolean {
  return tokenExpiresAt === null || tokenExpiresAt.getTime() < nowMs;
}
