import { decryptSecret, encryptSecret, isEncryptedPayload } from "@/lib/crypto";

export function encryptWebhookSecret(plaintext: string): string {
  return encryptSecret(plaintext);
}

export function decryptWebhookSecret(storedValue: string): string | null {
  if (!storedValue) return null;
  if (!isEncryptedPayload(storedValue)) {
    return storedValue;
  }
  try {
    return decryptSecret(storedValue);
  } catch (error) {
    console.error(
      "[webhooks] Webhook signing secret could not be decrypted; it may have been encrypted with a different APP_ENCRYPTION_KEY.",
      error instanceof Error ? error.message : String(error),
    );
    return null;
  }
}
