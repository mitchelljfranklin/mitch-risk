export function createRoleErrorRedirect(
  message: string,
  uniqueId: string = crypto.randomUUID(),
): string {
  const params = new URLSearchParams({
    roleError: message,
    roleErrorId: uniqueId,
  });
  return `/admin/roles?${params.toString()}`;
}
