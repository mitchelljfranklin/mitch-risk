import { addUtcDays, utcDayStartOf } from "@/lib/calendar-dates";

export type TrustBadgeExpiryState = {
  expired: boolean;
  expiringSoon: boolean;
};

export function getTrustBadgeExpiryState(
  expiresDate: Date | null,
  now: Date = new Date(),
): TrustBadgeExpiryState {
  if (!expiresDate) {
    return { expired: false, expiringSoon: false };
  }
  const today = utcDayStartOf(now);
  const expiresDay = utcDayStartOf(expiresDate);
  const expired = expiresDay.getTime() < today.getTime();
  const expiringSoon =
    !expired && expiresDay.getTime() <= addUtcDays(today, 30).getTime();
  return { expired, expiringSoon };
}
