-- Track the session generation so a password change, disable, or delete can
-- revoke every JWT issued before the change.
ALTER TABLE "users" ADD COLUMN "sessionVersion" INTEGER NOT NULL DEFAULT 0;
