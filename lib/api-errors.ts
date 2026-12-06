export class RateLimitedError extends Error {
  readonly retryAfterSeconds = 60;

  constructor() {
    super("Too many requests");
    this.name = "RateLimitedError";
  }
}

export function rateLimitedResponse(error: RateLimitedError): Response {
  return Response.json(
    { error: "Too many requests" },
    {
      status: 429,
      headers: { "Retry-After": String(error.retryAfterSeconds) },
    },
  );
}
