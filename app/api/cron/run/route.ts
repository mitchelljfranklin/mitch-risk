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
    // Throttle attempts so a short/guessable secret can't be brute-forced
    // online even though the comparison itself is constant-time.
    const clientIp = getClientIp(request.headers);
    const limit = rateLimitWithRetryAfter("cron-secret", clientIp, 10);
    if (!limit.allowed) {
      return rateLimitedResponse(new RateLimitedError(limit.retryAfterSeconds));
    }
    if (!timingSafeEqualString(providedSecret, env.CRON_SECRET)) {
      return apiError("Unauthorized", 401);
    }

    const result = await runScheduledJobsOnce();
    if (!result) {
      return apiError("A scheduled job run is already in progress", 409);
    }
    return Response.json(result);
  });
}
