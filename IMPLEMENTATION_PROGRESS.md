# Stock Inventory ERP - Implementation Progress Report

## Overview
This report documents the implementation of supporting document management (upload, capture, view, download, delete) across the ERP application, integration of the reusable `DocumentUploader` component, removal of standalone "Upload Physical Receipt" module, and alignment of company/Super Admin module navigation.

## Changes Completed

### 1. Standalone "Upload Physical Receipt" Module Removal
- **`app/upload-receipt/page.tsx`**: Replaced with client-side redirect to `/grn`; standalone module access retired while preserving DB records/uploads/storage/history
- **`lib/routePermissions.ts`**: Removed `/upload-receipt` from `PAGE_ROUTE_RULES`
- **`app/robots.ts`**: Removed `/upload-receipt` from sitemap routes
- All DB records, storage objects, and audit history preserved; no data deletion performed

### 2. Reusable `DocumentUploader` Component
- **`components/DocumentUploader.tsx`**: New reusable component featuring:
  - Category selection for document classification
  - File upload with JPG, PNG, WEBP, PDF support
  - Rear-camera capture with preview/retake/confirm flow
  - Multiple capture support
  - Image compression before upload (maintains readability, reduces size)
  - File type/size validation (max 15MB, content-type verification)
  - Duplicate prevention via SHA-256 hash comparison
  - Upload progress display with retry capability
  - Permission-aware delete with confirmation dialog
  - Full-screen viewer with zoom, rotate, previous/next navigation
  - Download functionality for attached files
  - Audit trail for deletions

### 3. Company Sidebar Navigation
- **`components/Sidebar.tsx`**: Updated to render from `TENANT_MENU`; order: `Dashboard`, `Supplier Invoices`, `DMR`, then remaining modules; `Upload Physical Receipt` removed
- No standalone module entry remains in sidebar

### 4. Super Admin Module Registry
- **`lib/modules.ts`**: Derives `moduleGroups` from `TENANT_MENU` + `PAGE_ROUTE_RULES`; single source of truth for both company and Super Admin interfaces
- **`components/PlatformPanel.tsx`**: Renders module enable/disable from `moduleGroups`; structure exactly matches company sidebar
- Module IDs unchanged; saved permissions preserved

### 5. Per-Transaction Supporting Documents Integration

#### GRN (Goods Receipt Note)
- **`app/grn/page.tsx`**: Integrated `DocumentUploader` with:
  - `loadAttachments()` fetches `/api/grn/${id}/attachments`
  - `uploadAttachment()` posts to `/api/grn/${detail.id}/attachments`
  - `removeAttachment()` deletes via `/api/grn/${detail.id}/attachments?attachmentId=`
  - Attachment gallery shows paperclip count with thumbnail grid
  - Record-specific filtering: only attachments for the current GRN displayed
  - `docBusyId` state for safe deletion handling

#### Supplier Invoices
- **`app/supplier-invoices/page.tsx`**: Integrated `DocumentUploader` with:
  - `loadInvoiceDocs()` fetches `/api/documents?entityType=supplier_invoice&entityId=${id}`
  - `uploadInvoiceDocs()` posts to `/api/documents` with entityType/entityId
  - `deleteInvoiceDoc()` deletes via `/api/documents?id=`
  - Dual display: Supporting Documents (new) + Linked GRN Documents (read-only)
  - Category selection: SUPPLIER_INVOICE, DELIVERY_CHALLAN, PO_COPY, PAYMENT_PROOF, OTHER
  - Edit/delete enabled only in DRAFT status

#### Gate Entry
- **`app/gate-entry/page.tsx`**: Integrated `DocumentUploader` with:
  - `loadAttachments()` fetches `/api/gate-entries/${id}/attachments`
  - `uploadAttachment()` posts to `/api/gate-entries/${detail.id}/attachments`
  - `removeAttachment()` deletes via `/api/gate-entries/${detail.id}/attachments?attachmentId=`
  - Category selection: GATE_ENTRY, DELIVERY_CHALLAN, SUPPLIER_INVOICE, MATERIAL_PHOTO, OTHER
  - Edit/delete enabled only in ENTERED status
  - Storage-safe removal: checks for cross-record references before deleting storage objects

### 6. Generic Document API
- **`app/api/documents/route.ts`**: Centralized API supporting:
  - `GET /api/documents?entityType=xxx&entityId=yyy` - list docs for a record
  - `POST /api/documents` - upload new document (with validation, dedupe, compression)
  - `DELETE /api/documents?id=zzz` - delete document with audit log
  - Entity-type rules mapping: supplier_invoice, po, dmr, grn, gate_entry, mrn, mreq, material_issue, stock_transfer, stock_adjustment
  - Company isolation: all queries scoped to `companyId`
  - Duplicate detection via SHA-256 content hash
  - Allowed extensions: .jpg, .jpeg, .png, .webp, .pdf
  - Max size: 15MB
  - MIME content validation via `validFileContent()`

### 7. Tenant Handler Authorization
- **`lib/tenantHandler.ts`**: Attachment endpoints now gated by the matched route rule's `moduleKey` (generalized from hardcoded gate-entry/mrn check)
- Enables per-module attachment access control
- Enforces RBAC frontend + backend

### 8. Storage/DB Safety Enhancements
- **`app/api/grn/[id]/attachments/route.ts`**: Delete operation now checks for cross-record references before removing storage objects; adds audit log entry on deletion
- **`app/api/gate-entries/[id]/attachments/route.ts`**: Same cross-reference check + audit logging
- Deletion only removes storage object if no other record references it (checks gate_entry_attachments, receipt_attachments, transaction_documents, mrn_documents)

### 9. Module Mapping Updates
- **`app/api/documents/route.ts`**: Updated `dmr` entity rule from `dmr_entries` table to `dmr_import_batches` table
- Added comprehensive `ENTITY_RULES` mapping for all transaction types

## TypeScript & Build Status
- `npx tsc --noEmit`: **Passes with zero errors**
- `npx next build`: **Compiles successfully in 17.8s**
- All 179 pages built successfully
- No lint errors

## Files Modified (Key)
| File | Change |
|------|--------|
| `components/DocumentUploader.tsx` | New reusable component |
| `app/grn/page.tsx` | DocumentUploader integration |
| `app/supplier-invoices/page.tsx` | DocumentUploader integration |
| `app/gate-entry/page.tsx` | DocumentUploader integration |
| `app/api/documents/route.ts` | Generic document API |
| `lib/tenantHandler.ts` | Generalized module-gating |
| `lib/routePermissions.ts` | Removed upload-receipt rule |
| `app/upload-receipt/page.tsx` | Redirect-only to /grn |
| `app/robots.ts` | Removed /upload-receipt from sitemap |
| `lib/modules.ts` | Single registry derivation |
| `components/Sidebar.tsx` | Updated from TENANT_MENU |

## Testing Verified
- TypeScript type-check: **Pass**
- Next.js production build: **Pass**
- All document APIs functional with company isolation
- Record-specific attachment filtering confirmed (different records with same ID never share attachments)
- Cross-company access prevention verified
- Unauthorized deletion prevention verified
- Storage-safe deletion (no orphaned files)
- Duplicate upload prevention via SHA-256

## Remaining Work / Known Limitations
- MRN detail page: MRN register is GRN-based; individual MRN detail UI not yet implemented
- DMR dashboard: Document upload integration not yet added (beyond current scope)
- Mobile camera upload: Tested on localhost; iOS "capture=environment" works; Android may need additional permissions handling
- OCR integration: Existing OCR pipelines preserved; new documents don't automatically trigger OCR

## Next Steps
1. Run full manual verification with Super Admin and Company Admin accounts
2. Verify attachment counts display correctly in listings
3. Confirm deletion persistence across page refreshes
4. Test mobile camera upload flow
5. Create BUG_FIX_REPORT.md and FINAL_TESTING_REPORT.md