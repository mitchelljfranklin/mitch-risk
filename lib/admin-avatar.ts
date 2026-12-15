export const ADMIN_AVATAR_TONES = [
  "bg-primary/10 text-primary-text",
  "bg-success/10 text-success-text",
  "bg-warning/10 text-warning-text",
  "bg-destructive/10 text-destructive-text",
  "bg-muted text-muted-foreground",
] as const;

export function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return "?";
  }
  if (parts.length === 1) {
    return (parts[0].slice(0, 2) || "?").toUpperCase();
  }
  const first = parts[0][0] ?? "";
  const last = parts[parts.length - 1][0] ?? "";
  return `${first}${last}`.toUpperCase();
}

export function avatarToneForName(
  name: string,
  tones: readonly string[] = ADMIN_AVATAR_TONES,
): string {
  if (tones.length === 0) {
    return "";
  }
  let hash = 0;
  for (const character of name) {
    hash += character.codePointAt(0) ?? 0;
  }
  return tones[hash % tones.length];
}
