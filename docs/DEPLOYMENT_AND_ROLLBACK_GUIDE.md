# Deployment and Rollback Guide

Date: 2026-12-21
Project: stock-inventory-erp-v1
Status: REFERENCE

## Deploy

1. `npx tsc --noEmit`, `npm run build`, `node tests/web/api-read-audit.mjs`.
2. Commit and push to `main` (Vercel auto-deploys) or promote a preview deployment.
3. Required env on Vercel: `DATABASE_URL`, `SESSION_SECRET`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_DOCUMENTS_BUCKET`, `APP_URL`, `CRON_SECRET`.

## Rollback

- Application: Vercel -> Deployments -> previous READY deployment -> Promote, or `git revert <sha>` and push.
- Database: this pass used only additive changes (`ADD COLUMN IF NOT EXISTS`); no destructive migration was applied. Schema template changes are versioned in `platform.schema_template`.
- OCR: set `OCR_INLINE_PROCESSING=0` to stop inline processing; the queue remains durable.

## OCR worker

`APP_URL=https://<deployment> CRON_SECRET=<secret> node scripts/ocr-worker.mjs` or the Dockerfile in `deploy/ocr-worker/`.
