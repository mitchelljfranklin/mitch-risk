import { env } from "@/lib/env";
import { timingSafeEqualString } from "@/lib/timing-safe";
import { getClientIp } from "@/lib/client-ip";
import { RateLimitedError, rateLimitedResponse } from "@/lib/api-errors";
import { apiError, runApiHandler } from "@/lib/api-response";
import { rateLimitWithRetryAfter } from "@/lib/rate-limit";
import { runScheduledJobsOnce } from "@/lib/scheduler";

export async function GET(request: Request) {
  return runApiHandler(async () => {
    const providedSecret = request.headers.get("x-cron-secret");
    if (!timingSafeEqualString(providedSecret, env.CRON_SECRET)) {
      // Throttle failed attempts only, so unauthenticated traffic cannot
      // exhaust a shared bucket and lock out the legitimate external trigger.
      const clientIp = getClientIp(request.headers);
      const limit = rateLimitWithRetryAfter(
        "cron-secret-failure",
        clientIp,
        10,
      );
      if (!limit.allowed) {
        return rateLimitedResponse(
          new RateLimitedError(limit.retryAfterSeconds),
        );
      }
      return apiError("Unauthorized", 401);
    }

    const result = await runScheduledJobsOnce();
    if (!result) {
      return apiError("A scheduled job run is already in progress", 409);
    }
    return Response.json(result);
  });
}
