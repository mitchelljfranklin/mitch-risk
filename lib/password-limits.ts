export const PASSWORD_MAX_BYTES = 72;

export function isPasswordWithinMaxBytes(password: string): boolean {
  return new TextEncoder().encode(password).length <= PASSWORD_MAX_BYTES;
}
