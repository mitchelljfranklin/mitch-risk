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

export function isIdleWarningDue(params: {
  lastServerPingAt: Date;
  timeoutMinutes: number;
  now?: Date;
  countdownSeconds?: number;
}): boolean {
  if (params.timeoutMinutes <= 0) return false;
  const now = params.now ?? new Date();
  const timeoutMs = params.timeoutMinutes * 60_000;
  const warningMs = Math.max(
    0,
    timeoutMs - (params.countdownSeconds ?? 60) * 1000,
  );
  return now.getTime() - params.lastServerPingAt.getTime() >= warningMs;
}
