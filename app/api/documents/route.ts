import { tenantHandler } from '@/lib/tenantHandler';
import { documentKey, putObject, removeObject, validFileContent } from '@/lib/storage';
import { NextRequest, NextResponse } from 'next/server';
import path from 'path';
import crypto from 'crypto';
import { d1Query, d1Run } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';

const ALLOWED_EXT: Record<string, string> = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.pdf': 'application/pdf' };
const MAX_SIZE = 15 * 1024 * 1024;
const ENTITY_RULES: Record<string, { page: string; table: string; moduleKey?: string }> = {
  supplier_invoice: { page: 'po', table: 'supplier_invoices' },
  po: { page: 'po', table: 'purchase_orders' },
  dmr: { page: 'dmr', table: 'dmr_entries' },
  grn: { page: 'grn', table: 'grn_receipts' },
  gate_entry: { page: 'gate-entry', table: 'gate_entries' },
  mrn: { page: 'grn', table: 'grn_receipts' },
  mreq: { page: 'mreq', table: 'mreq_requests' },
  material_issue: { page: 'stock-issues', table: 'stock_issues' },
  stock_transfer: { page: 'stock-transfers', table: 'stock_transfers' },
  stock_adjustment: { page: 'stock-management', table: 'stock_adjustments' },
};

function ruleFor(entityType: string) {
  const r = ENTITY_RULES[entityType];
  if (!r) throw Object.assign(new Error('Unsupported document entity type'), { status: 400 });
  return r;
}

async function assertEntity(companyId: string, entityType: string, entityId: string, writing = false) {
  const r = ruleFor(entityType);
  const columns = entityType === 'supplier_invoice' && writing ? 'id, status' : 'id';
  const [row] = await d1Query(`SELECT ${columns} FROM ${r.table} WHERE id = ? AND companyId = ?`, [entityId, companyId]);
  if (!row) throw Object.assign(new Error('Record not found'), { status: 404 });
  if (writing && entityType === 'supplier_invoice' && row.status === 'CANCELLED') throw Object.assign(new Error('Cancelled invoice documents are read-only'), { status: 409 });
  return r;
}

async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const sp = request.nextUrl.searchParams;
    const entityType = String(sp.get('entityType') || '');
    const entityId = String(sp.get('entityId') || '');
    const r = ruleFor(entityType);
    requirePermission(user, r.page, 'view');
    if (!entityId) return NextResponse.json({ error: 'entityId is required' }, { status: 400 });
    await assertEntity(user.companyId, entityType, entityId);
    const rows = await d1Query(
      `SELECT id, category, fileName, storedPath, mimeType, sizeBytes, uploadedByName, createdAt
       FROM transaction_documents WHERE companyId = ? AND entityType = ? AND entityId = ? ORDER BY createdAt DESC`,
      [user.companyId, entityType, entityId]
    ).catch(() => []);
    return NextResponse.json(rows);
  } catch (err) { return handleApiError(err); }
}

async function runPOST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const formData = await request.formData();
    const entityType = String(formData.get('entityType') || '');
    const entityId = String(formData.get('entityId') || '');
    const category = String(formData.get('category') || 'SUPPORTING_DOCUMENT').slice(0, 60);
    const r = ruleFor(entityType);
    requirePermission(user, r.page, 'edit');
    if (!entityId) return NextResponse.json({ error: 'entityId is required' }, { status: 400 });
    await assertEntity(user.companyId, entityType, entityId, true);
    const file = formData.get('file') as File | null;
    if (!file) return NextResponse.json({ error: 'Missing file' }, { status: 400 });
    if (file.size <= 0 || file.size > MAX_SIZE) return NextResponse.json({ error: 'File too large (max 15MB)' }, { status: 400 });
    const ext = path.extname(file.name).toLowerCase();
    if (!ALLOWED_EXT[ext]) return NextResponse.json({ error: 'Only JPG, JPEG, PNG, WEBP, PDF allowed' }, { status: 400 });
    const buf = Buffer.from(await file.arrayBuffer());
    if (!validFileContent(ext, buf)) return NextResponse.json({ error: 'File content does not match its extension' }, { status: 400 });
    const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
    const [dup] = await d1Query('SELECT id FROM transaction_documents WHERE companyId=? AND entityType=? AND entityId=? AND sha256=?', [user.companyId, entityType, entityId, sha256]).catch(() => [null]);
    if (dup) return NextResponse.json({ error: 'This file is already attached to this record' }, { status: 409 });
    const key = documentKey(user.companyId, entityType, file.name);
    await putObject(key, buf, ext);
    const id = `doc_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    await d1Run(
      `INSERT INTO transaction_documents (id, companyId, entityType, entityId, category, fileName, storedPath, mimeType, sizeBytes, sha256, uploadedBy, uploadedByName)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, user.companyId, entityType, entityId, category, file.name, key, file.type || ALLOWED_EXT[ext], buf.length, sha256, user.id, user.name]
    );
    return NextResponse.json({ ok: true, id, fileName: file.name, storedPath: key });
  } catch (err) { return handleApiError(err); }
}

async function runDELETE(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const sp = request.nextUrl.searchParams;
    const id = String(sp.get('id') || '');
    if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 });
    const [row] = await d1Query<any>('SELECT id, entityType, entityId, fileName, storedPath FROM transaction_documents WHERE id=? AND companyId=?', [id, user.companyId]);
    if (!row) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    const r = ruleFor(String(row.entityType));
    requirePermission(user, r.page, 'delete');
    if (row.entityType === 'supplier_invoice') await assertEntity(user.companyId, 'supplier_invoice', String(row.entityId), true);
    await d1Run('DELETE FROM transaction_documents WHERE id=? AND companyId=?', [id, user.companyId]);
    // remove object only if no other record references it
    const [ref1] = await d1Query<any>('SELECT id FROM transaction_documents WHERE storedPath=? AND companyId=? LIMIT 1', [row.storedPath, user.companyId]).catch(() => [null]);
    const [ref2] = await d1Query<any>('SELECT id FROM receipt_attachments WHERE storedPath=? AND companyId=? LIMIT 1', [row.storedPath, user.companyId]).catch(() => [null]);
    const [ref3] = await d1Query<any>('SELECT id FROM gate_entry_attachments WHERE storedPath=? AND companyId=? LIMIT 1', [row.storedPath, user.companyId]).catch(() => [null]);
    const [ref4] = await d1Query<any>('SELECT d.id FROM mrn_documents d JOIN mrn_receipts m ON m.id=d.mrnId WHERE d.filePath=? AND m.companyId=? LIMIT 1', [row.storedPath, user.companyId]).catch(() => [null]);
    if (!ref1 && !ref2 && !ref3 && !ref4) await removeObject(String(row.storedPath)).catch(() => {});
    await d1Run(
      `INSERT INTO audit_logs (id, companyId, userId, userName, action, entityType, entityId, changes, ipAddress, timestamp)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
      [`aud_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`, user.companyId, user.id, user.name, 'DELETE_ATTACHMENT', row.entityType, row.entityId, JSON.stringify({ attachmentId: id, entityType: row.entityType, entityId: row.entityId, fileName: row.fileName }), request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown']
    ).catch(() => {});
    return NextResponse.json({ ok: true });
  } catch (err) { return handleApiError(err); }
}

export const GET = tenantHandler(runGET);
export const POST = tenantHandler(runPOST);
export const DELETE = tenantHandler(runDELETE);
