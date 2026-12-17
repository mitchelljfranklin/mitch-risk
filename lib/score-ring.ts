export function scoreRingDashOffset(
  score: number | null | undefined,
  radius: number,
): number {
  const circumference = 2 * Math.PI * radius;
  if (typeof score !== "number" || !Number.isFinite(score)) {
    return circumference;
  }
  const clamped = Math.max(0, Math.min(1, score));
  return circumference * (1 - clamped);
}
