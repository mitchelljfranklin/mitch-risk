export function extractDatabaseName(databaseUrl: string): string | null {
  const trimmedUrl = databaseUrl.trim();
  if (!trimmedUrl) {
    return null;
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(trimmedUrl);
  } catch {
    return null;
  }

  if (
    parsedUrl.protocol !== "postgres:" &&
    parsedUrl.protocol !== "postgresql:"
  ) {
    return null;
  }

  const pathWithoutLeadingSlashes = parsedUrl.pathname.replace(/^\/+/, "");
  const encodedDatabaseName = pathWithoutLeadingSlashes.split("/")[0];
  if (!encodedDatabaseName) {
    return null;
  }

  try {
    return decodeURIComponent(encodedDatabaseName);
  } catch {
    return null;
  }
}

export function looksLikeTestDatabase(databaseUrl: string): boolean {
  const databaseName = extractDatabaseName(databaseUrl);
  if (!databaseName) {
    return false;
  }
  const normalized = databaseName.toLowerCase();
  return (
    normalized === "test" ||
    normalized.endsWith("_test") ||
    normalized.endsWith("-test")
  );
}
