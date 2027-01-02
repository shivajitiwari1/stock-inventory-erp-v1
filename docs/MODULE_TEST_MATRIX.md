# Module test matrix, 2 January 2027

**Live page** = loads on the live site without errors or sideways scrolling at 1366, 390 and 320px. **Workflow** = create, approve and guard rules run on an isolated local database with ledger checks.

| Module | Live page | Workflow | Status |
|---|---|---|---|
| Material requisition | PASS | PASS | PASS |
| Purchase requisition | PASS | PASS | PASS |
| RFQ, quotations, comparison | PASS | PASS | PASS |
| Purchase order | PASS | PASS | PASS |
| Gate entry | PASS | PASS | PASS |
| GRN | PASS | PASS | PASS |
| Quality inspection | PASS | PASS | PASS |
| Supplier invoices | PASS | PASS | PASS |
| Payables and payments | PASS | PASS | PASS |
| Purchase return | PASS | PASS, stock and supplier balance | FIXED — VERIFIED (local) |
| Stock issue | PASS | PASS | PASS |
| Material return | PASS | PASS | FIXED, VERIFIED |
| Reservations | PASS | PASS | PASS |
| Stock transfers | PASS | PASS | PASS |
| Stock adjustment and scrap | PASS | PASS, second-person approval | FIXED — VERIFIED (local) |
| Physical verification | PASS | PASS | PASS |
| Work orders, contractor bills | PASS | PASS | PASS |
| Labour billing | PASS | PASS | PASS |
| Projects | PASS | PASS | PASS |
| MRN, bin transfer, consumption, supply receipts | PASS | NOT TESTED | IN PROGRESS |
| DMR register, mapping, import, reports | PASS | Entry and export PASS; import and mapping NOT TESTED | IN PROGRESS |
| Products, suppliers, contractors, departments, units, warehouses, other masters | PASS | NOT TESTED | IN PROGRESS |
| Users, roles, sequences, approval settings, company settings | PASS | NOT TESTED | IN PROGRESS |
| Reports (stock, purchase, supplier, GST, project, payment) | PASS | PASS, totals and Excel exports match transactions | FIXED — VERIFIED (local) |
| Dashboard | PASS | PASS live, figures and card links | FIXED — VERIFIED |
| Notifications, alerts, audit logs, support | PASS | NOT TESTED | IN PROGRESS |
| OCR | PASS | PASS live, image and PDF | FIXED — VERIFIED |
| Backup and restore | PASS live on QA20261220 | Backup, archive, restore check PASS; rebuilding lost data NOT AVAILABLE | IN PROGRESS |
| Super Admin | PASS, 22 pages and 6 company tabs | Access control, modules, suspend, hold, archive, restore PASS live; plans, billing, delete PASS locally only | PASS |

## Cross-cutting checks

| Check | Result |
|---|---|
| Signed-out access | 239 requests, none exposed data |
| No-permission staff | Reads only own session, modules and project list; writes refused |
| Cross-tenant record access | 24 requests, all refused |
| Live data integrity (4 tenant schemas) | No negative stock, ledger mismatches, overpayments or duplicate invoices |
| Unit tests, typecheck, production build | 258 of 258, pass, pass |
| Accessibility (axe, 20 pages) | No serious or critical violations |
| Firefox and WebKit, live | 16 of 16 page checks pass |
| Live API time | Typically 340 to 620 ms from India |
