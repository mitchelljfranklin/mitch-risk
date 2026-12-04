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

export function isSessionIdle(params: {
  lastActiveAt: Date;
  timeoutMinutes: number;
  now?: Date;
}): boolean {
  if (params.timeoutMinutes <= 0) return false;
  const now = params.now ?? new Date();
  return (
    now.getTime() - params.lastActiveAt.getTime() >=
    params.timeoutMinutes * 60_000
  );
}
