-- Payment Terms master: term type, due-date basis, advance, grace,
-- reminder schedule and milestone/installment schedule.
-- Additive only; existing terms keep their code/name/days.

ALTER TABLE payment_terms ADD COLUMN IF NOT EXISTS "termType" extensions.citext DEFAULT 'NET';
ALTER TABLE payment_terms ADD COLUMN IF NOT EXISTS "dueDateBasis" extensions.citext DEFAULT 'INVOICE_DATE';
ALTER TABLE payment_terms ADD COLUMN IF NOT EXISTS "advancePercent" numeric(8,4);
ALTER TABLE payment_terms ADD COLUMN IF NOT EXISTS "graceDays" integer DEFAULT 0;
ALTER TABLE payment_terms ADD COLUMN IF NOT EXISTS "reminderDays" extensions.citext DEFAULT '7,3,1,0';
ALTER TABLE payment_terms ADD COLUMN IF NOT EXISTS "milestones" extensions.citext;
