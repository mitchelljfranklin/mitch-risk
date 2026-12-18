import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";

const KEY_NAMESPACE = "mrk_";
const LOOKUP_BYTES = 4;
const SECRET_BYTES = 24;
const BCRYPT_ROUNDS = 12;

export type GeneratedApiKey = {
  fullKey: string;
  keyPrefix: string;
  displayPrefix: string;
};

export function generateApiKey(): GeneratedApiKey {
  const lookup = randomBytes(LOOKUP_BYTES).toString("hex");
  const secret = randomBytes(SECRET_BYTES).toString("hex");
  const keyPrefix = `${KEY_NAMESPACE}${lookup}`;
  const fullKey = `${keyPrefix}.${secret}`;
  const displayPrefix = `${keyPrefix}…`;
  return { fullKey, keyPrefix, displayPrefix };
}

export function extractKeyPrefix(key: string): string | null {
  if (!key.startsWith(KEY_NAMESPACE)) return null;
  const separatorIndex = key.indexOf(".");
  if (separatorIndex <= KEY_NAMESPACE.length) return null;
  return key.slice(0, separatorIndex);
}

export async function hashApiKey(key: string): Promise<string> {
  return bcrypt.hash(key, BCRYPT_ROUNDS);
}

export async function verifyApiKey(
  key: string,
  hash: string,
): Promise<boolean> {
  return bcrypt.compare(key, hash);
}

export { isIpAllowed } from "@/lib/ip-allowlist";
