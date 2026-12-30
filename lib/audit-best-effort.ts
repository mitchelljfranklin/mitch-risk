import { logAudit } from "@/lib/db/audit";

export async function logAuditBestEffort(
  ...args: Parameters<typeof logAudit>
): Promise<void> {
  try {
    await logAudit(...args);
  } catch (error: unknown) {
    console.error(
      "[audit] failed to write audit log:",
      error instanceof Error ? error.message : String(error),
    );
  }
}
