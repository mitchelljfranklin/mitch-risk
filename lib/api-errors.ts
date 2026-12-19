export class RateLimitedError extends Error {
  readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds = 60) {
    super("Too many requests");
    this.name = "RateLimitedError";
    this.retryAfterSeconds =
      Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0
        ? Math.max(1, Math.ceil(retryAfterSeconds))
        : 60;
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
