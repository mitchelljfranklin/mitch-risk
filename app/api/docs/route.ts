import { authResultHasPermission } from "@/lib/api-auth";
import { authenticateRequestSafe } from "@/lib/api-auth-safe";
import { apiError, runApiHandler } from "@/lib/api-response";
import { PERMISSIONS } from "@/lib/permissions";
import spec from "@/lib/openapi.json";

const RAW_APP_URL = process.env.APP_URL ?? "http://localhost:3000";
// Swagger "Try it out" concatenates servers[].url with each path (e.g.
// /v1/vendors). The spec's paths are relative to /api, so the served server
// URL must carry that prefix or every interactive request 404s.
const SPEC = {
  ...spec,
  servers: [
    {
      url: `${RAW_APP_URL.replace(/\/+$/, "")}/api`,
      description: "mitch-risk API server",
    },
  ],
};

export async function GET(request: Request) {
  return runApiHandler(async () => {
    const auth = await authenticateRequestSafe(request);
    if (auth instanceof Response) return auth;
    if (!authResultHasPermission(auth, PERMISSIONS.API_MANAGE)) {
      return apiError("Forbidden", 403);
    }
    return Response.json(SPEC);
  });
}
