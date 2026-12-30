import { createHmac } from "node:crypto";

import {
  type WebhookEvent,
  type WebhookPlatform,
} from "../prisma/generated/prisma/client";
import { listEnabledWebhookEndpointsForEvent } from "@/lib/db/webhooks";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { fetchPinnedHttps, resolvePublicHttpsTarget } from "@/lib/public-fetch";
import { decryptWebhookSecret } from "@/lib/webhook-crypto";
import {
  redactWebhookUrl,
  webhookEndpointDisplayName,
} from "@/lib/webhook-redaction";

type WebhookPayload = Record<string, unknown>;

export function canManageWebhookData(permissions: readonly string[]): boolean {
  return (
    hasPermission(permissions, PERMISSIONS.VENDORS_VIEW) &&
    hasPermission(permissions, PERMISSIONS.ASSESSMENTS_VIEW)
  );
}

const REQUEST_TIMEOUT_MS = 10_000;

// Runtime values mirrored from the Prisma enums so actions can validate
// formData without importing generated client internals at runtime.
export const WEBHOOK_EVENT_VALUES = [
  "ASSESSMENT_SUBMITTED",
  "ASSESSMENT_OVERDUE",
  "FINDING_CREATED",
  "FINDING_RESOLVED",
  "CERTIFICATION_EXPIRING",
] as const satisfies readonly WebhookEvent[];

export const WEBHOOK_PLATFORM_VALUES = [
  "GENERIC",
  "SLACK",
  "MICROSOFT_TEAMS",
  "DISCORD",
] as const satisfies readonly WebhookPlatform[];

export {
  validateWebhookTarget,
  validateWebhookTargetWithDns,
  type WebhookTargetErrorCode,
  type WebhookTargetValidation,
} from "@/lib/public-fetch";

const EVENT_LABELS: Record<string, string> = {
  ASSESSMENT_SUBMITTED: "Assessment submitted",
  ASSESSMENT_OVERDUE: "Assessment overdue",
  FINDING_CREATED: "Finding created",
  FINDING_RESOLVED: "Finding resolved",
  CERTIFICATION_EXPIRING: "Certification expiring",
};

function formatSlackMessage(
  event: WebhookEvent,
  payload: WebhookPayload,
): string {
  const title = EVENT_LABELS[event] ?? event;
  const fields: { title: string; value: string }[] = [];

  for (const [key, value] of Object.entries(payload)) {
    if (value != null && key !== "event" && key !== "timestamp") {
      const label = key
        .replace(/([A-Z])/g, " $1")
        .replace(/^./, (s) => s.toUpperCase());
      fields.push({ title: label, value: String(value) });
    }
  }

  return JSON.stringify({
    blocks: [
      {
        type: "header",
        text: { type: "plain_text", text: `:mega: ${title}`, emoji: true },
      },
      { type: "divider" },
      {
        type: "section",
        fields: fields.map((field) => ({
          type: "mrkdwn",
          text: `*${field.title}:*\n${field.value}`,
        })),
      },
      {
        type: "context",
        elements: [
          {
            type: "mrkdwn",
            text: `_Dispatched at ${new Date().toLocaleString()}_`,
          },
        ],
      },
    ],
  });
}

function formatTeamsMessage(
  event: WebhookEvent,
  payload: WebhookPayload,
): string {
  const title = EVENT_LABELS[event] ?? event;
  const facts = Object.entries(payload)
    .filter(([, value]) => value != null)
    .map(([key, value]) => {
      const label = key
        .replace(/([A-Z])/g, " $1")
        .replace(/^./, (s) => s.toUpperCase());
      return { name: label, value: String(value) };
    });

  return JSON.stringify({
    type: "message",
    attachments: [
      {
        contentType: "application/vnd.microsoft.card.adaptive",
        content: {
          type: "AdaptiveCard",
          version: "1.4",
          body: [
            {
              type: "TextBlock",
              text: title,
              weight: "bolder",
              size: "medium",
            },
            { type: "FactSet", facts },
          ],
        },
      },
    ],
  });
}

function formatDiscordMessage(
  event: WebhookEvent,
  payload: WebhookPayload,
): string {
  const title = EVENT_LABELS[event] ?? event;
  const fields = Object.entries(payload)
    .filter(([, value]) => value != null)
    .map(([key, value]) => {
      const label = key
        .replace(/([A-Z])/g, " $1")
        .replace(/^./, (s) => s.toUpperCase());
      return { name: label, value: String(value), inline: true };
    });

  return JSON.stringify({
    embeds: [
      {
        title,
        color: 3447003,
        fields,
        timestamp: new Date().toISOString(),
        footer: { text: "Mitch‑Risk" },
      },
    ],
  });
}

function signPayload(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(payload).digest("hex");
}

async function deliverWebhook(
  url: string,
  secret: string,
  body: string,
  platform: WebhookPlatform,
  event: WebhookEvent,
): Promise<string | null> {
  const target = await resolvePublicHttpsTarget(url);
  if (!target.ok) {
    console.error(`Webhook target rejected: ${target.code}`);
    return `webhook target rejected (${target.code})`;
  }

  const isGeneric = platform === "GENERIC";
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  if (isGeneric) {
    headers["X-MitchRisk-Signature"] = `sha256=${signPayload(secret, body)}`;
    headers["X-MitchRisk-Event"] = event;
  }

  const result = await fetchPinnedHttps(target, {
    method: "POST",
    headers,
    body,
    maxBytes: 64 * 1024,
    timeoutMs: REQUEST_TIMEOUT_MS,
    readBody: false,
  });
  if (!result.ok) {
    console.error(`Webhook dispatch to ${redactWebhookUrl(url)} failed`);
    return `webhook transport failed (${result.reason})`;
  }
  if (result.status < 200 || result.status >= 300) {
    return `webhook delivery returned HTTP ${result.status}`;
  }
  return null;
}

const PLATFORM_FORMATTERS: Record<
  string,
  (event: WebhookEvent, payload: WebhookPayload) => string
> = {
  SLACK: formatSlackMessage,
  MICROSOFT_TEAMS: formatTeamsMessage,
  DISCORD: formatDiscordMessage,
};

export type WebhookDispatchResult = {
  attempted: number;
  delivered: number;
  failed: number;
  firstError: string | null;
};

export async function dispatchWebhook(
  event: WebhookEvent,
  payload: WebhookPayload,
): Promise<WebhookDispatchResult> {
  const endpoints = await listEnabledWebhookEndpointsForEvent(event);
  let delivered = 0;
  let failed = 0;
  let firstError: string | null = null;
  const recordFailure = (message: string) => {
    failed++;
    firstError ??= message;
  };

  for (const endpoint of endpoints) {
    let signingSecret = "";
    if (endpoint.platform === "GENERIC") {
      const decryptedSecret = decryptWebhookSecret(endpoint.secret);
      if (decryptedSecret === null) {
        console.error(
          `Webhook endpoint ${endpoint.id} has an unreadable signing secret; delivery skipped`,
        );
        recordFailure("webhook signing secret could not be decrypted");
        continue;
      }
      signingSecret = decryptedSecret;
    }

    const formatter = PLATFORM_FORMATTERS[endpoint.platform];
    const body = formatter
      ? formatter(event, payload)
      : JSON.stringify({
          event,
          timestamp: new Date().toISOString(),
          data: payload,
        });

    const deliveryError = await deliverWebhook(
      endpoint.url,
      signingSecret,
      body,
      endpoint.platform,
      event,
    );

    if (deliveryError) {
      recordFailure(deliveryError);
      console.warn(
        `Webhook delivery failed for ${webhookEndpointDisplayName(endpoint.name)} (${redactWebhookUrl(endpoint.url)}, event: ${event})`,
      );
      continue;
    }
    delivered++;
  }

  return {
    attempted: delivered + failed,
    delivered,
    failed,
    firstError,
  };
}
