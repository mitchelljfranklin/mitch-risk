import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

import { MAX_UPLOAD_MB } from "./lib/upload-limits";

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingIncludes: {
    "/api/**/*": ["./lib/pdf/fonts/**/*"],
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
