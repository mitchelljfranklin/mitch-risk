import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

import { securityHeaderConfigEntries } from "./lib/security-headers";
import { MAX_ATTACHMENT_MB, MULTIPART_OVERHEAD_MB } from "./lib/upload-limits";

function resolveAllowedDevOrigins(): string[] {
  const rawAppUrl = process.env.APP_URL?.trim();
  if (!rawAppUrl) {
    return [];
  }
  try {
    const { hostname } = new URL(rawAppUrl);
    return hostname && !hostname.includes("*") ? [hostname] : [];
  } catch {
    return [];
  }
}

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // Dev-only: Next blocks HMR and dev resources from hostnames other than
  // localhost. Allow the configured APP_URL hostname so testing through a local
  // proxy or custom hostname works out of the box.
  allowedDevOrigins: resolveAllowedDevOrigins(),
  outputFileTracingIncludes: {
    "/api/**/*": ["./lib/pdf/fonts/**/*"],
  },
  async headers() {
    return [
      {
        source: "/api/:path*",
        headers: securityHeaderConfigEntries(),
      },
    ];
  },
  experimental: {
    serverActions: {
      // Server Actions handle authenticated admin/vendor/trust-center
      // attachments capped at MAX_ATTACHMENT_MB, not the portal upload limit.
      // Portal evidence goes through /api/portal/[token]/evidence, which is
      // excluded from the proxy and enforces maxUploadMb before parsing.
      bodySizeLimit: `${MAX_ATTACHMENT_MB + MULTIPART_OVERHEAD_MB}mb`,
    },
    // Keep proxy-buffered bodies aligned with the Server Action ceiling so
    // public page actions do not receive the full portal upload allowance.
    proxyClientMaxBodySize: `${MAX_ATTACHMENT_MB + MULTIPART_OVERHEAD_MB}mb`,
  },
};

const withNextIntl = createNextIntlPlugin("./lib/i18n/request.ts");

export default withNextIntl(nextConfig);
