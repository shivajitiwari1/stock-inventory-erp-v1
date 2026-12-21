# Final Testing Report - Document Upload Visibility and Gate Entry Attachment Migration

**Date:** 2026-12-22  
**Scope:** localhost code changes plus additive Supabase tenant migration application. No production deploy was made in this step.

## Changes tested

1. Supabase migration runner
   - `scripts/apply-supabase-schema.mjs`
   - `database/tenant/0026_gate_entry_attachments.sql`
   - `database/tenant/0027_gate_entry_attachment_fk.sql`

2. Document visibility UI
   - `app/grn/page.tsx`
   - `app/supplier-invoices/page.tsx`

## Commands and results

| Check | Command | Result |
|---|---|---|
| TypeScript | `npx tsc --noEmit` | PASS |
| Production build | `npm run build` | PASS |
| Migration apply | `node scripts/apply-supabase-schema.mjs --api` | PASS - completed with `Schema apply complete.` |
| Migration verification | Management API query over `pg_namespace`, `information_schema.columns`, `pg_constraint`, `has_table_privilege`, `platform.schema_migrations` | PASS for both existing tenant schemas |
| Targeted lint | `npx eslint app/supplier-invoices/page.tsx app/grn/page.tsx scripts/apply-supabase-schema.mjs` | 2 pre-existing `react-hooks/set-state-in-effect` errors only; no new lint errors from this change |

## Migration verification detail

Both existing `erp_tenant_*` schemas now report:

- `gate_entry_attachments`: present
- Column count: 12
- `fk_gate_entry_attach_entry`: present
- `erp_runtime` SELECT/INSERT/UPDATE/DELETE privilege: true
- `tenant/0026_gate_entry_attachments.sql` migration record: 1
- `tenant/0027_gate_entry_attachment_fk.sql` applied successfully by the corrected runner

No company data was deleted. The migration was additive only.

## UI behavior implemented

- GRN attachment rows now show **View** and **Download**.
- Supplier Invoice detail modal now shows **Supporting Documents** from the linked GRN, with file name, category, size, uploader, **View** and **Download**.
- Lists with uploads show a `Docs` count with paperclip indicator: Gate Entry, GRN, MRN register, Supplier Invoices.

## Not verified in this environment

- Real-device camera capture and upload.
- Browser click-through of every new View/Download link (code compiled and built, but no automated UI test was run for the new links).
- End-to-end upload of a new Gate Entry file against the live Supabase tenant after migration.
- Full lint backlog (pre-existing errors remain outside the changed lines).

## Deployment

No Vercel/production deploy was performed in this step. The migration was applied to the Supabase project via the controlled Management API script at the user's request.
