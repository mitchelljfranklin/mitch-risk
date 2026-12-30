import { render } from "react-email";
import { marked } from "marked";

import { authResultHasPermission } from "@/lib/api-auth";
import { authenticateRequestSafe } from "@/lib/api-auth-safe";
import { apiError, runApiHandler } from "@/lib/api-response";
import { readJsonBodyWithinLimit } from "@/lib/request-body";
import { PERMISSIONS } from "@/lib/permissions";
import {
  getEmailTemplateSettings,
  getOrganizationSettings,
} from "@/lib/settings";
import { localizeEmailTemplates } from "@/lib/settings/email-template-defaults";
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

function buildSampleTokens(
  overrides: Record<string, string> = {},
): Record<string, string> {
  return {
    vendorName: "Acme Logistics",
    assessmentTitle: "Annual security review",
    portalUrl: "https://mitch-risk.local/portal/sample-token",
    dueDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
    reviewerName: "Internal reviewer",
    assessmentUrl: "https://mitch-risk.local/assessments/sample-id",
    portalPassword: "sample-password",
    message: "Please review these items and respond by the due date.",
    appName: "Mitch‑Risk",
    resetUrl: "https://mitch-risk.local/reset-password#token=sample-token",
    expiresIn: "24 hours",
    itemName: "SOC 2 Type II",
    expiresDate: new Date(Date.now() + 60 * 86400000)
      .toISOString()
      .slice(0, 10),
    vendorUrl: "https://mitch-risk.local/vendors/sample-id",
    ...overrides,
  };
}

async function renderPreview(
  templateType: string,
  tokenOverrides?: Record<string, string>,
): Promise<Response> {
  const definition = getEmailTemplateDefinition(templateType);
  if (!definition) {
    return apiError("Unknown template type", 400);
  }

  const [storedSettings, organization] = await Promise.all([
    getEmailTemplateSettings(),
    getOrganizationSettings(),
  ]);
  const settings = localizeEmailTemplates(
    storedSettings,
    organization.defaultLocale,
  );
  const rawSubject = String(
    settings[definition.subjectField] ?? definition.label,
  );
  const rawBody = String(
    settings[definition.bodyField] ??
      "This is a sample email body. Configure this template in Settings → Email.",
  );
  const sampleTokens = buildSampleTokens(tokenOverrides);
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
    return apiError("Failed to render email preview", 500);
  }
}

export async function GET(request: Request) {
  return runApiHandler(async () => {
    const auth = await authenticateRequestSafe(request);
    if (auth instanceof Response) return auth;
    if (!authResultHasPermission(auth, PERMISSIONS.SECURITY_MANAGE)) {
      return apiError("Forbidden", 403);
    }
    // Read-only preview renders must not invalidate the settings page cache.

    const url = new URL(request.url);
    const templateType = url.searchParams.get("templateType");
    if (!templateType) {
      return apiError("templateType query param is required", 400);
    }

    return renderPreview(templateType);
  });
}

export async function POST(request: Request) {
  return runApiHandler(async () => {
    const auth = await authenticateRequestSafe(request);
    if (auth instanceof Response) return auth;
    if (!authResultHasPermission(auth, PERMISSIONS.SECURITY_MANAGE)) {
      return apiError("Forbidden", 403);
    }

    const bodyResult = await readJsonBodyWithinLimit(request, 64 * 1024);
    if (!bodyResult.ok) {
      return apiError("Invalid JSON", 400);
    }
    const body = bodyResult.data;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return apiError("Invalid request body", 400);
    }

    const record = body as Record<string, unknown>;
    const templateType = record.templateType;
    if (
      typeof templateType !== "string" ||
      templateType.length === 0 ||
      templateType.length > 100
    ) {
      return apiError("templateType is required", 400);
    }

    const overrides: Record<string, string> = {};
    if (record.tokens !== undefined) {
      if (
        !record.tokens ||
        typeof record.tokens !== "object" ||
        Array.isArray(record.tokens)
      ) {
        return apiError("Invalid tokens", 400);
      }
      const tokenEntries = Object.entries(
        record.tokens as Record<string, unknown>,
      );
      if (
        tokenEntries.length > 50 ||
        tokenEntries.some(
          ([key, value]) =>
            key.length > 100 ||
            typeof value !== "string" ||
            value.length > 5000,
        )
      ) {
        return apiError("Invalid tokens", 400);
      }
      for (const [key, value] of tokenEntries) {
        overrides[key] = value as string;
      }
    }

    return renderPreview(templateType, overrides);
  });
}
