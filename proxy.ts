import { NextResponse, type NextRequest } from "next/server";

import { applySecurityHeaders } from "@/lib/security-headers";

const SWAGGER_CDN = "https://cdn.jsdelivr.net";

function buildContentSecurityPolicy(
  nonce: string,
  isDevelopment: boolean,
): string {
  const scriptSrc = [
    "'self'",
    `'nonce-${nonce}'`,
    "'strict-dynamic'",
    SWAGGER_CDN,
    "'unsafe-eval'",
  ]
    .filter(Boolean)
    .join(" ");

  const directives = [
    `default-src 'self'`,
    `script-src ${scriptSrc}`,
    `style-src 'self' 'unsafe-inline' ${SWAGGER_CDN}`,
    `img-src 'self' data: blob: ${SWAGGER_CDN}`,
    `font-src 'self' data: ${SWAGGER_CDN}`,
    `connect-src 'self'`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
  ];

  if (!isDevelopment) {
    directives.push(`report-uri /api/csp-report`);
  }

  return directives.join("; ");
}

function isDocumentRequest(request: NextRequest): boolean {
  if (request.method !== "GET") return false;
  // Server Actions and RSC navigations reuse the loaded document's scripts and
  // must not have their request headers rewritten (it drops the action result).
  if (request.headers.has("next-action")) return false;
  if (request.headers.get("rsc") === "1") return false;
  return request.headers.get("accept")?.includes("text/html") ?? false;
}

export function proxy(request: NextRequest) {
  // /api/** is excluded from the proxy matcher so Next does not buffer API
  // request bodies before route-level caps run; baseline security headers for
  // API responses come from next.config.ts headers() instead.

  // Only full HTML document loads get the nonce-based CSP: the nonce is injected
  // into the server-rendered scripts, so it only applies to a fresh document.
  // Server Actions / RSC / data requests get the baseline headers only, leaving
  // their request headers untouched so action results are delivered intact.
  if (!isDocumentRequest(request)) {
    const passthrough = NextResponse.next();
    applySecurityHeaders(passthrough.headers);
    return passthrough;
  }

  const nonce = btoa(crypto.randomUUID());
  const isDevelopment = process.env.NODE_ENV !== "production";
  const contentSecurityPolicy = buildContentSecurityPolicy(
    nonce,
    isDevelopment,
  );

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("content-security-policy", contentSecurityPolicy);

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });

  response.headers.set("content-security-policy", contentSecurityPolicy);
  applySecurityHeaders(response.headers);
  if (
    request.nextUrl.pathname === "/login" ||
    request.nextUrl.pathname === "/reset-password"
  ) {
    response.headers.set("referrer-policy", "no-referrer");
  }

  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!_next/static|_next/image|favicon.ico|api/).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
