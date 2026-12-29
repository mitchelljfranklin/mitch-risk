import { RateLimitedError, rateLimitedResponse } from "@/lib/api-errors";

export function apiError(message: string, status: number): Response {
  return Response.json({ error: message }, { status });
}

function withPrivateNoStore(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "private, no-store");
  headers.set("Vary", "Authorization, Cookie");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export async function runApiHandler(
  handler: () => Promise<Response>,
): Promise<Response> {
  try {
    return withPrivateNoStore(await handler());
  } catch (error: unknown) {
    if (error instanceof RateLimitedError) {
      return withPrivateNoStore(rateLimitedResponse(error));
    }
    console.error(
      "[api] unhandled error",
      error instanceof Error ? error.message : String(error),
    );
    return withPrivateNoStore(apiError("Internal error", 500));
  }
}
