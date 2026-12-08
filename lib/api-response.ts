import { RateLimitedError, rateLimitedResponse } from "@/lib/api-errors";

export function apiError(message: string, status: number): Response {
  return Response.json({ error: message }, { status });
}

export async function runApiHandler(
  handler: () => Promise<Response>,
): Promise<Response> {
  try {
    return await handler();
  } catch (error: unknown) {
    if (error instanceof RateLimitedError) {
      return rateLimitedResponse(error);
    }
    console.error(
      "[api] unhandled error",
      error instanceof Error ? error.message : String(error),
    );
    return apiError("Internal error", 500);
  }
}
