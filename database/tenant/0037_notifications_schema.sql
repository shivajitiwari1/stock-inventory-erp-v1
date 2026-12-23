-- Notifications schema completion.
-- The notifications API uses banner/acknowledgement/scheduling columns and a
-- notification_recipients table that were missing from tenant schemas
-- (GET /api/notifications failed with 42P01). Additive only.

ALTER TABLE notifications ADD COLUMN IF NOT EXISTS "showBanner" boolean DEFAULT true NOT NULL;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS "requiresAcknowledgement" boolean DEFAULT false NOT NULL;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS "actionUrl" extensions.citext;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS "actionLabel" extensions.citext;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS "startAt" extensions.citext;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS "expiresAt" extensions.citext;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS "isActive" boolean DEFAULT true NOT NULL;

CREATE TABLE IF NOT EXISTS notification_recipients (
  "id" extensions.citext NOT NULL,
  "companyId" extensions.citext NOT NULL,
  "notificationId" extensions.citext NOT NULL,
  "userId" extensions.citext NOT NULL,
  "deliveredAt" extensions.citext,
  "seenAt" extensions.citext,
  "readAt" extensions.citext,
  "acknowledgedAt" extensions.citext,
  "dismissedAt" extensions.citext,
  "createdAt" extensions.citext NOT NULL,
  CONSTRAINT "pk_notification_recipients" PRIMARY KEY ("id"),
  CONSTRAINT "fk_notification_recipients_notification" FOREIGN KEY ("notificationId") REFERENCES notifications("id") ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS "idx_notification_recipients_notification" ON notification_recipients ("notificationId");
CREATE INDEX IF NOT EXISTS "idx_notification_recipients_user" ON notification_recipients ("companyId", "userId");

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'erp_runtime') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON notification_recipients TO erp_runtime;
  END IF;
END $$;
