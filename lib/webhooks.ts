import { createHmac } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

import {
  type WebhookEvent,
  type WebhookPlatform,
} from "../prisma/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";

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

// Admin-entered webhook URLs are fetched server-side by dispatchWebhook, so
// the target must be a public HTTPS address — otherwise the webhook feature
// becomes an SSRF pivot into whatever network the container sits on.
export type WebhookTargetErrorCode =
  "invalidUrl" | "httpsRequired" | "publicOnly";
export type WebhookTargetValidation =
  { ok: true } | { ok: false; reason: string; code: WebhookTargetErrorCode };

export function validateWebhookTarget(rawUrl: string): WebhookTargetValidation {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    return {
      ok: false,
      reason: "Enter a valid URL.",
      code: "invalidUrl",
    };
  }

  if (parsedUrl.protocol !== "https:") {
    return {
      ok: false,
      reason: "Webhook URLs must use HTTPS.",
      code: "httpsRequired",
    };
  }

  const hostname = normalizeHostname(parsedUrl.hostname);
  if (isBlockedHostname(hostname)) {
    return {
      ok: false,
      reason:
        "Webhook URLs must point to a public address — internal and loopback hosts are not allowed.",
      code: "publicOnly",
    };
  }

  return { ok: true };
}

export async function validateWebhookTargetWithDns(
  rawUrl: string,
): Promise<WebhookTargetValidation> {
  const basicValidation = validateWebhookTarget(rawUrl);
  if (!basicValidation.ok) {
    return basicValidation;
  }

  const hostname = normalizeHostname(new URL(rawUrl).hostname);
  if (isIP(hostname) !== 0) {
    return basicValidation;
  }

  // Reserved test domains are not publicly resolvable and are used by the
  // test suite; production hostnames still go through the resolver.
  if (
    process.env.NODE_ENV === "test" &&
    /\.(test|example|invalid)$/i.test(hostname)
  ) {
    return basicValidation;
  }

  try {
    const addresses = await lookup(hostname, { all: true, verbatim: true });
    if (
      addresses.length === 0 ||
      addresses.some((entry) => isBlockedHostname(entry.address))
    ) {
      return publicTargetError();
    }
  } catch {
    return publicTargetError();
  }

  return basicValidation;
}

function publicTargetError(): WebhookTargetValidation {
  return {
    ok: false,
    reason:
      "Webhook URLs must point to a public address — internal and loopback hosts are not allowed.",
    code: "publicOnly",
  };
}

function normalizeHostname(hostname: string): string {
  return hostname.toLowerCase().replace(/^\[|\]$/g, "");
}

function isBlockedHostname(hostname: string): boolean {
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal")
  ) {
    return true;
  }

  const ipVersion = isIP(hostname);
  if (ipVersion === 4) {
    return isBlockedIpv4(hostname);
  }
  if (ipVersion === 6) {
    return isBlockedIpv6(hostname);
  }

  return false;
}

function isBlockedIpv4(address: string): boolean {
  const octets = address.split(".").map(Number);
  if (
    octets.length !== 4 ||
    octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)
  ) {
    return true;
  }
  const [first, second, third] = octets;
  if (first === 0 || first === 10 || first === 127) return true;
  if (first === 100 && second >= 64 && second <= 127) return true;
  if (first === 169 && second === 254) return true;
  if (first === 172 && second >= 16 && second <= 31) return true;
  if (first === 192 && second === 0 && (third === 0 || third === 2)) {
    return true;
  }
  if (first === 192 && second === 168) return true;
  if (first === 198 && (second === 18 || second === 19)) return true;
  if (first === 198 && second === 51 && third === 100) return true;
  if (first === 203 && second === 0 && third === 113) return true;
  if (first >= 224) return true;
  return false;
}

function mappedIpv4FromIpv6(address: string): string | null {
  const dotted = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(address);
  if (dotted) return dotted[1] ?? null;

  const hexadecimal = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(address);
  if (!hexadecimal) return null;
  const high = Number.parseInt(hexadecimal[1] ?? "", 16);
  const low = Number.parseInt(hexadecimal[2] ?? "", 16);
  if (Number.isNaN(high) || Number.isNaN(low)) return null;
  return `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`;
}

function isBlockedIpv6(address: string): boolean {
  const normalized = address.toLowerCase();
  if (normalized === "::" || normalized === "::1") return true;

  const mappedIpv4 = mappedIpv4FromIpv6(normalized);
  if (mappedIpv4) return isBlockedIpv4(mappedIpv4);

  if (/^f[cd]/.test(normalized)) return true;
  if (/^fe[89ab]/.test(normalized)) return true;
  if (normalized.startsWith("ff")) return true;
  if (normalized.startsWith("64:ff9b:")) return true;
  if (normalized.startsWith("2001:db8:")) return true;

  return false;
}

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
): Promise<boolean> {
  const target = await validateWebhookTargetWithDns(url);
  if (!target.ok) {
    console.error(`Webhook target rejected: ${target.code}`);
    return false;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  const isGeneric = platform === "GENERIC";
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  if (isGeneric) {
    headers["X-MitchRisk-Signature"] = `sha256=${signPayload(secret, body)}`;
    headers["X-MitchRisk-Event"] = "webhook";
  }

  try {
    const response = await fetch(url, {
      method: "POST",
      headers,
      body,
      signal: controller.signal,
      redirect: "error",
    });

    return response.ok;
  } catch {
    console.error(`Webhook dispatch to ${url} failed`);
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

const PLATFORM_FORMATTERS: Record<
  string,
  (event: WebhookEvent, payload: WebhookPayload) => string
> = {
  SLACK: formatSlackMessage,
  MICROSOFT_TEAMS: formatTeamsMessage,
  DISCORD: formatDiscordMessage,
};

export async function dispatchWebhook(
  event: WebhookEvent,
  payload: WebhookPayload,
): Promise<void> {
  const endpoints = await prisma.webhookEndpoint.findMany({
    where: { enabled: true, events: { has: event } },
  });

  if (endpoints.length === 0) return;

  for (const endpoint of endpoints) {
    const formatter = PLATFORM_FORMATTERS[endpoint.platform];
    const body = formatter
      ? formatter(event, payload)
      : JSON.stringify({
          event,
          timestamp: new Date().toISOString(),
          data: payload,
        });

    const delivered = await deliverWebhook(
      endpoint.url,
      endpoint.secret,
      body,
      endpoint.platform,
    );

    if (!delivered) {
      console.warn(
        `Webhook delivery failed for ${endpoint.url} (event: ${event})`,
      );
    }
  }
}
