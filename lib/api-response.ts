import { RateLimitedError, rateLimitedResponse } from "@/lib/api-errors";

export function apiError(
  message: string,
  status: number,
  headers?: HeadersInit,
): Response {
  return Response.json({ error: message }, { status, headers });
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

export type ApiHandlerOptions = {
  allowPublicCache?: boolean;
};

export async function runApiHandler(
  handler: () => Promise<Response>,
  options: ApiHandlerOptions = {},
): Promise<Response> {
  try {
    const response = await handler();
    if (
      options.allowPublicCache &&
      response.ok &&
      /^public\b/i.test(response.headers.get("Cache-Control") ?? "")
    ) {
      return response;
    }
    return withPrivateNoStore(response);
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
