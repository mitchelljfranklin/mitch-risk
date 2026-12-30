export function createUserErrorRedirect(
  message: string,
  uniqueId: string = crypto.randomUUID(),
): string {
  const params = new URLSearchParams({
    userError: message,
    userErrorId: uniqueId,
  });
  return `/admin/users?${params.toString()}`;
}
