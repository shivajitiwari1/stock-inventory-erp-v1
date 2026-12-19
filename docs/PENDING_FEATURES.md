# Pending Features

Updated: 18 December 2026

## Implemented and verified this cycle

- Public SaaS website: home, features, industries, pricing, about, support, contact, register, demo, legal pages, sitemap/robots
- Company registration request flow (pending-approval model, quotas, honeypot, rate limits) + Super Admin approval with real provisioning (`services/companyProvisioning.ts`)
- Super Admin website management (`/admin/website`): content, plans, registrations, demo requests, contact messages, tickets
- Separate Super Admin portal (`/superadmin/login`) vs company login
- Password reset token flow; support tickets; contact/demo enquiries
- Database reset with verified backup; Medhavya company, both admin accounts, 10 roles, 9 demo users, masters (3 warehouses / 5 projects / 5 departments / 15 UOMs / 10 categories / 20 suppliers / 100 products)

## Pending

| Item | Status | Notes |
|---|---|---|
| Transactional demo dataset (POs, posted GRNs/MRNs, MIS, returns, transfers, invoices, approval requests) | PENDING | Generate through the real document services |
| DMR demo entries (100) | PENDING | Historical register only; never replayed to stock |
| OCR sample documents (10) | PENDING | Needs the OCR worker run |
| Support ticket demo rows (5) | PENDING | |
| Email delivery (verification / reset links) | BLOCKED | No SMTP locally; tokens are delivered via the admin console/private file |
| Hindi OCR | PENDING | hin traineddata not bundled |
| Scanned-PDF OCR | BLOCKED | Page rendering unavailable locally |
| Playwright UI suites for new pages | PENDING | |
| Per-company database provisioning | PENDING | Single-DB multi-company architecture documented; dedicated DBs are a deployment step |
| Six-month deletion lifecycle | PARTIAL | Guarded dry-run documented; scheduled deletion disabled in development |
