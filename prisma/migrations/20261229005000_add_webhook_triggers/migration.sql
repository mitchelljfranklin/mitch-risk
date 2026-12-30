CREATE TABLE "webhook_triggers" (
    "id" TEXT NOT NULL,
    "event" "WebhookEvent" NOT NULL,
    "entityId" TEXT NOT NULL,
    "windowKey" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "webhook_triggers_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "webhook_triggers_event_entityId_windowKey_key" ON "webhook_triggers"("event", "entityId", "windowKey");

CREATE INDEX "webhook_triggers_createdAt_idx" ON "webhook_triggers"("createdAt");
