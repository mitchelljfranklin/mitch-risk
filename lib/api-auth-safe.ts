import {
  type AuthenticateRequestOptions,
  type AuthResult,
  authenticateRequest,
} from "@/lib/api-auth";
import { RateLimitedError, rateLimitedResponse } from "@/lib/api-errors";
import { apiError } from "@/lib/api-response";

export async function authenticateRequestSafe(
  request: Request,
  options?: AuthenticateRequestOptions,
): Promise<AuthResult | Response> {
  try {
    const auth = await authenticateRequest(request, options);
    return auth ?? apiError("Unauthorized", 401);
  } catch (error: unknown) {
    if (error instanceof RateLimitedError) {
      return rateLimitedResponse(error);
    }
    throw error;
  }
}
