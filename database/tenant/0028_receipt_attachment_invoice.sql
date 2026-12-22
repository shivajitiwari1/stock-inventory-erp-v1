-- Tag receipt attachments with the supplier invoice they belong to, so invoice
-- screens show only their own documents instead of every attachment on the GRN.
ALTER TABLE receipt_attachments ADD COLUMN IF NOT EXISTS "invoiceId" extensions.citext;
CREATE INDEX IF NOT EXISTS "idx_receipt_attach_invoice" ON receipt_attachments ("invoiceId");

-- Best-effort backfill: when a GRN is linked to exactly one supplier invoice,
-- the invoice documents on that GRN belong to that invoice.
UPDATE receipt_attachments a
SET "invoiceId" = sub."invoiceId"
FROM (
  SELECT DISTINCT ON (i."grnId", i."companyId") i."grnId", i."companyId", i."id" AS "invoiceId"
  FROM supplier_invoices i
  WHERE i."grnId" IS NOT NULL
    AND (SELECT COUNT(*) FROM supplier_invoices x
         WHERE x."grnId" = i."grnId" AND x."companyId" = i."companyId") = 1
) sub
WHERE a."grnId" = sub."grnId"
  AND a."companyId" = sub."companyId"
  AND a."invoiceId" IS NULL
  AND a."category" = 'SUPPLIER_INVOICE';
