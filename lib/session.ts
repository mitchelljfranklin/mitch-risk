export function computeSessionExpiry(
  sessionTimeoutMinutes: number,
): number | undefined {
  return sessionTimeoutMinutes > 0
    ? Math.floor(Date.now() / 1000) + sessionTimeoutMinutes * 60
    : undefined;
}

export type SessionUserState = {
  disabled: boolean;
  sessionVersion: number;
};

export function isSessionActive(params: {
  dbUser: SessionUserState | null;
  tokenSessionVersion: unknown;
}): boolean {
  if (!params.dbUser) return false;
  if (params.dbUser.disabled) return false;
  return params.tokenSessionVersion === params.dbUser.sessionVersion;
}
