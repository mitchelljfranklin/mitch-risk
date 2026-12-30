const UNNAMED_WEBHOOK_LABEL = "Unnamed webhook";

export function redactWebhookUrl(rawUrl: string): string {
  try {
    const parsedUrl = new URL(rawUrl);
    return parsedUrl.origin === "null" ? "[redacted]" : parsedUrl.origin;
  } catch {
    return "[redacted]";
  }
}

export function webhookEndpointDisplayName(
  name: string | null | undefined,
): string {
  const trimmed = name?.trim() ?? "";
  return trimmed.length > 0 ? trimmed : UNNAMED_WEBHOOK_LABEL;
}
