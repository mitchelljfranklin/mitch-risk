import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

import { securityHeaderConfigEntries } from "./lib/security-headers";
import { MAX_UPLOAD_MB } from "./lib/upload-limits";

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
      // Server Actions default to a 1 MB body. Evidence and trust-center
      // uploads are capped at MAX_UPLOAD_MB in settings, so leave room for
      // multipart boundaries and field metadata.
      bodySizeLimit: `${MAX_UPLOAD_MB + 5}mb`,
    },
    // Next buffers request bodies for the proxy; the default 10 MB cap would
    // silently truncate larger uploads before the Server Action sees them.
    proxyClientMaxBodySize: `${MAX_UPLOAD_MB + 5}mb`,
  },
};

const withNextIntl = createNextIntlPlugin("./lib/i18n/request.ts");

export default withNextIntl(nextConfig);
