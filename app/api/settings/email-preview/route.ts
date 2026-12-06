import { render } from "react-email";
import { marked } from "marked";

import { authResultHasPermission } from "@/lib/api-auth";
import { authenticateRequestSafe } from "@/lib/api-auth-safe";
import { apiError } from "@/lib/api-response";
import { PERMISSIONS } from "@/lib/permissions";
import {
  getEmailTemplateSettings,
  getOrganizationSettings,
} from "@/lib/settings";
import { getEmailTemplateDefinition } from "@/lib/settings/email-templates";
import { localeDirection } from "@/lib/i18n/config";
import { DynamicEmail } from "@/emails/dynamic";

function replaceTokens(text: string, tokens: Record<string, string>): string {
  return text.replace(
    /\{\{(\w+)\}\}/g,
    (_, key: string) => tokens[key] ?? `{{${key}}}`,
  );
}

const PREVIEW_HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  "Content-Security-Policy":
    "default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
};

export async function GET(request: Request) {
  const auth = await authenticateRequestSafe(request);
  if (auth instanceof Response) return auth;
  if (!authResultHasPermission(auth, PERMISSIONS.SETTINGS_MANAGE)) {
    return apiError("Forbidden", 403);
  }
  // Read-only preview renders must not invalidate the settings page cache.

  const url = new URL(request.url);
  const templateType = url.searchParams.get("templateType");

  if (!templateType) {
    return new Response("templateType query param is required", {
      status: 400,
    });
  }

  const definition = getEmailTemplateDefinition(templateType);
  if (!definition) {
    return new Response("Unknown template type", { status: 400 });
  }

  const settings = await getEmailTemplateSettings();
  const organization = await getOrganizationSettings();
  const rawSubject = String(
    settings[definition.subjectField] ?? definition.label,
  );
  const rawBody = String(
    settings[definition.bodyField] ??
      "This is a sample email body. Configure this template in Settings → Email.",
  );

  const sampleTokens: Record<string, string> = {
    vendorName: "Acme Logistics",
    assessmentTitle: "Annual security review",
    portalUrl: "https://mitch-risk.local/portal/sample-token",
    dueDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
    reviewerName: "Internal reviewer",
    assessmentUrl: "https://mitch-risk.local/assessments/sample-id",
    portalPassword: "sample-password",
    message: "Please review these items and respond by the due date.",
    appName: "Mitch‑Risk",
    resetUrl: "https://mitch-risk.local/reset-password?token=sample-token",
    expiresIn: "24 hours",
    itemName: "SOC 2 Type II",
    expiresDate: new Date(Date.now() + 60 * 86400000)
      .toISOString()
      .slice(0, 10),
    vendorUrl: "https://mitch-risk.local/vendors/sample-id",
  };

  const heading = replaceTokens(rawSubject, sampleTokens);
  const bodyText = replaceTokens(rawBody, sampleTokens);

  try {
    const htmlBody = await marked.parse(bodyText);
    const html = await render(
      DynamicEmail({
        heading,
        body: bodyText,
        htmlBody,
        language: organization.defaultLocale,
        direction: localeDirection(organization.defaultLocale),
      }),
    );

    return new Response(html, {
      headers: PREVIEW_HEADERS,
    });
  } catch (error) {
    console.error(
      "Email preview render failed:",
      error instanceof Error ? error.message : String(error),
    );
    return new Response("Failed to render email preview", { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await authenticateRequestSafe(request);
  if (auth instanceof Response) return auth;
  if (!authResultHasPermission(auth, PERMISSIONS.SETTINGS_MANAGE)) {
    return apiError("Forbidden", 403);
  }

  let body: { templateType?: string; tokens?: Record<string, string> };
  try {
    body = await request.json();
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }

  const { templateType, tokens = {} } = body;

  if (!templateType) {
    return new Response("templateType is required", { status: 400 });
  }

  const definition = getEmailTemplateDefinition(templateType);
  if (!definition) {
    return new Response("Unknown template type", { status: 400 });
  }

  const settings = await getEmailTemplateSettings();
  const organization = await getOrganizationSettings();
  const rawSubject = String(
    settings[definition.subjectField] ?? definition.label,
  );
  const rawBody = String(
    settings[definition.bodyField] ??
      "This is a sample email body. Configure this template in Settings → Email.",
  );

  const sampleTokens: Record<string, string> = {
    vendorName: "Acme Logistics",
    assessmentTitle: "Annual security review",
    portalUrl: "https://mitch-risk.local/portal/sample-token",
    dueDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
    reviewerName: "Internal reviewer",
    assessmentUrl: "https://mitch-risk.local/assessments/sample-id",
    portalPassword: "sample-password",
    message: "Please review these items and respond by the due date.",
    appName: "Mitch‑Risk",
    resetUrl: "https://mitch-risk.local/reset-password?token=sample-token",
    expiresIn: "24 hours",
    itemName: "SOC 2 Type II",
    expiresDate: new Date(Date.now() + 60 * 86400000)
      .toISOString()
      .slice(0, 10),
    vendorUrl: "https://mitch-risk.local/vendors/sample-id",
    ...tokens,
  };

  const heading = replaceTokens(rawSubject, sampleTokens);
  const bodyText = replaceTokens(rawBody, sampleTokens);

  try {
    const htmlBody = await marked.parse(bodyText);
    const html = await render(
      DynamicEmail({
        heading,
        body: bodyText,
        htmlBody,
        language: organization.defaultLocale,
        direction: localeDirection(organization.defaultLocale),
      }),
    );

    return new Response(html, {
      headers: PREVIEW_HEADERS,
    });
  } catch (error) {
    console.error(
      "Email preview render failed:",
      error instanceof Error ? error.message : String(error),
    );
    return new Response("Failed to render email preview", { status: 500 });
  }
}
