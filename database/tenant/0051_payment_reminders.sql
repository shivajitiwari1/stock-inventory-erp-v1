-- Payment reminder ledger: one row per (payable, kind, due date) so reminders
-- are never sent twice, and are re-evaluated when a bill is paid/cancelled or
-- its due date is corrected.
-- Additive only.

CREATE TABLE IF NOT EXISTS payment_reminders (
  "id" extensions.citext NOT NULL,
  "companyId" extensions.citext NOT NULL,
  "payableId" extensions.citext NOT NULL,
  "kind" extensions.citext NOT NULL,
  "dueDate" extensions.citext NOT NULL,
  "amount" numeric(18,4),
  "sentAt" timestamp(0) without time zone,
  "notificationId" extensions.citext,
  "createdAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc') NOT NULL,
  CONSTRAINT "pk_payment_reminders" PRIMARY KEY ("id"),
  CONSTRAINT "uq_payment_reminders_payable_kind_due" UNIQUE ("payableId", "kind", "dueDate")
);
CREATE INDEX IF NOT EXISTS "idx_payment_reminders_company" ON payment_reminders ("companyId");
CREATE INDEX IF NOT EXISTS "idx_payment_reminders_payable" ON payment_reminders ("payableId");
