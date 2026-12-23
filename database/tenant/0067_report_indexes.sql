-- Indexes backing the inventory / project cost reports (additive, no data change).
-- Every report is company-scoped and groups by a project dimension, so the
-- composite indexes lead with companyId.

CREATE INDEX IF NOT EXISTS "idx_dmr_entries_company_receipt_date" ON dmr_entries ("companyId", "materialReceiptDate");
CREATE INDEX IF NOT EXISTS "idx_dmr_entries_company_project_cc" ON dmr_entries ("companyId", "projectId", "costCentreId");

CREATE INDEX IF NOT EXISTS "idx_grn_receipts_project" ON grn_receipts ("companyId", "projectId");
CREATE INDEX IF NOT EXISTS "idx_grn_receipts_cost_centre" ON grn_receipts ("companyId", "costCentreId");
CREATE INDEX IF NOT EXISTS "idx_grn_items_grn" ON grn_items ("grnId");

CREATE INDEX IF NOT EXISTS "idx_purchase_orders_project" ON purchase_orders ("companyId", "projectId");
CREATE INDEX IF NOT EXISTS "idx_purchase_orders_cost_centre" ON purchase_orders ("companyId", "costCentreId");
CREATE INDEX IF NOT EXISTS "idx_purchase_order_items_po" ON purchase_order_items ("poId");

CREATE INDEX IF NOT EXISTS "idx_payables_project" ON payables ("companyId", "projectId");
CREATE INDEX IF NOT EXISTS "idx_payables_department" ON payables ("companyId", "departmentId");

CREATE INDEX IF NOT EXISTS "idx_stock_ledger_company_source" ON stock_ledger ("companyId", "sourceType", "sourceId");
