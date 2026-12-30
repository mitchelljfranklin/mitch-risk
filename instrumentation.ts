export async function register() {
  // Only the Node.js runtime hosts the scheduler, and never during
  // `next build` (instrumentation is evaluated there too).
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;

  const { convergeSystemRolePermissions } = await import("@/lib/db/roles");
  try {
    await convergeSystemRolePermissions();
  } catch (error: unknown) {
    // Never block boot on convergence — the scheduler and app must still
    // come up; the next restart retries.
    console.error(
      "[boot] System role permission convergence failed:",
      error instanceof Error ? error.message : String(error),
    );
  }

  const { encryptLegacyAccessTokens } = await import("@/lib/db/assessments");
  try {
    const encryptedTokens = await encryptLegacyAccessTokens();
    if (encryptedTokens > 0) {
      console.log(
        `[boot] Encrypted ${encryptedTokens} legacy portal access token(s).`,
      );
    }
  } catch (error: unknown) {
    console.error(
      "[boot] Legacy portal token encryption failed:",
      error instanceof Error ? error.message : String(error),
    );
  }

  const { encryptLegacyWebhookSecrets } = await import("@/lib/db/webhooks");
  try {
    const encryptedSecrets = await encryptLegacyWebhookSecrets();
    if (encryptedSecrets > 0) {
      console.log(
        `[boot] Encrypted ${encryptedSecrets} legacy webhook signing secret(s).`,
      );
    }
  } catch (error: unknown) {
    console.error(
      "[boot] Legacy webhook secret encryption failed:",
      error instanceof Error ? error.message : String(error),
    );
  }

  const { startScheduler } = await import("@/lib/scheduler");
  startScheduler();
}
