import { type Prisma } from "../prisma/generated/prisma/client";
import { type AuthResult } from "@/lib/api-auth";
import { logAudit } from "@/lib/db/audit";

export function logApiAudit(
  auth: AuthResult,
  action: string,
  entityType: string,
  entityId: string,
  meta?: Prisma.InputJsonObject,
  entityName?: string,
): Promise<unknown> {
  return logAudit(
    auth.userId,
    action,
    entityType,
    entityId,
    {
      via: "api",
      apiKeyId: auth.apiKeyId ?? null,
      ...meta,
    },
    entityName,
  );
}
