import { z } from "zod";

export const environmentSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
    AUTH_SECRET: z
      .string()
      .min(32, "AUTH_SECRET must be at least 32 characters"),
    APP_ENCRYPTION_KEY: z
      .string()
      .min(32, "APP_ENCRYPTION_KEY must be at least 32 characters"),
    APP_URL: z.string().min(1).default("http://localhost:3000"),
    CRON_SECRET: z.preprocess((value) => {
      if (typeof value !== "string") {
        return value;
      }
      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : undefined;
    }, z.string().min(1).optional()),
    EVIDENCE_STORAGE_PATH: z.string().min(1).default("./.storage/evidence"),
    TRUSTED_PROXY_COUNT: z.coerce.number().int().min(0).default(0),
    CLIENT_IP_HEADER: z.preprocess((value) => {
      if (typeof value !== "string") {
        return value;
      }
      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : undefined;
    }, z.string().min(1).optional()),
    SCHEDULER_ENABLED: z.preprocess((value) => {
      if (typeof value !== "string") {
        return value;
      }
      const normalized = value.trim().toLowerCase();
      if (normalized.length === 0) {
        return undefined;
      }
      if (["true", "1", "yes", "on"].includes(normalized)) {
        return true;
      }
      if (["false", "0", "no", "off"].includes(normalized)) {
        return false;
      }
      return value;
    }, z.boolean().default(true)),
  })
  .superRefine((values, context) => {
    const isBuildPhase = process.env.NEXT_PHASE === "phase-production-build";
    const isProduction = values.NODE_ENV === "production" && !isBuildPhase;
    if (isProduction && !values.CRON_SECRET) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["CRON_SECRET"],
        message: "CRON_SECRET is required in production",
      });
    }
    // A short cron secret is brute-forceable online despite timing-safe
    // comparison, so enforce real entropy where the endpoint is exposed.
    if (
      isProduction &&
      values.CRON_SECRET !== undefined &&
      values.CRON_SECRET.length < 32
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["CRON_SECRET"],
        message: "CRON_SECRET must be at least 32 characters in production",
      });
    }
    if (isProduction && !isTrustedProxyConfigured(values)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["TRUSTED_PROXY_COUNT"],
        message:
          "TRUSTED_PROXY_COUNT or CLIENT_IP_HEADER is required in production",
      });
    }
  });

export type Environment = z.infer<typeof environmentSchema>;

export function isTrustedProxyConfigured(values: {
  TRUSTED_PROXY_COUNT: number;
  CLIENT_IP_HEADER?: string;
}): boolean {
  return values.TRUSTED_PROXY_COUNT > 0 || Boolean(values.CLIENT_IP_HEADER);
}

export function isLoopbackUrl(appUrl: string): boolean {
  try {
    const url = new URL(appUrl);
    return (
      url.hostname === "localhost" ||
      url.hostname === "127.0.0.1" ||
      url.hostname === "[::1]" ||
      url.hostname === "::1" ||
      url.hostname.endsWith(".localhost")
    );
  } catch {
    return false;
  }
}

export function deriveAuthUrl(
  existingAuthUrl: string | undefined,
  appUrl: string,
): string {
  const trimmed = existingAuthUrl?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : appUrl;
}

export function resolveAuthUrl(values: {
  nodeEnv: Environment["NODE_ENV"];
  existingAuthUrl: string | undefined;
  appUrl: string;
}): string | undefined {
  if (values.nodeEnv === "production") {
    return deriveAuthUrl(values.existingAuthUrl, values.appUrl);
  }
  const trimmed = values.existingAuthUrl?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : undefined;
}

function loadEnvironment(): Environment {
  const parsed = environmentSchema.safeParse(process.env);

  if (!parsed.success) {
    const issues = parsed.error.issues
      .map(
        (issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`,
      )
      .join("\n");
    throw new Error(`Invalid environment variables:\n${issues}`);
  }

  // Auth.js (NextAuth) builds OAuth callback URLs from AUTH_URL, not APP_URL.
  // In production default it to APP_URL so a single public-URL setting drives
  // both app links and SSO redirect URIs; an explicit AUTH_URL still takes
  // precedence. In development leave it unset unless explicitly configured so
  // Auth.js derives the origin from the request host (localhost, LAN IP, or a
  // local proxy) instead of redirecting the developer to a deployed APP_URL.
  const resolvedAuthUrl = resolveAuthUrl({
    nodeEnv: parsed.data.NODE_ENV,
    existingAuthUrl: process.env.AUTH_URL,
    appUrl: parsed.data.APP_URL,
  });
  if (resolvedAuthUrl) {
    process.env.AUTH_URL = resolvedAuthUrl;
  } else {
    delete process.env.AUTH_URL;
  }

  return parsed.data;
}

export const env = loadEnvironment();
