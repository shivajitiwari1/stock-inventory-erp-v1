import {tenantHandler} from '@/lib/tenantHandler';
import {documentKey, putObject, removeObject, validFileContent} from '@/lib/storage';
import { NextRequest, NextResponse } from 'next/server';
import path from 'path';
import crypto from 'crypto';
import { d1Query, d1Run } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';

type RouteContext = { params: Promise<{ id: string }> };

const ALLOWED_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
};
const CATEGORIES = new Set(['ORIGINAL_MRN', 'SUPPLIER_INVOICE', 'DELIVERY_CHALLAN', 'GATE_ENTRY', 'MATERIAL_PHOTO', 'QUALITY_REPORT']);
const MAX_SIZE = 15 * 1024 * 1024;

async function runGET(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'grn', 'view');
    const { id } = await context.params;

    const [grn] = await d1Query('SELECT id FROM grn_receipts WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (!grn) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const invoiceId = request.nextUrl.searchParams.get('invoiceId');
    let sql = `SELECT id, category, fileName, storedPath, mimeType, sizeBytes, sha256, invoiceId, uploadedByName, createdAt
       FROM receipt_attachments WHERE grnId = ? AND companyId = ?`;
    const params: unknown[] = [id, user.companyId];
    if (invoiceId) { sql += ` AND invoiceId = ?`; params.push(invoiceId); }
    const attachments = await d1Query(sql + ` ORDER BY createdAt DESC`, params);
    return NextResponse.json(attachments);
  } catch (err) {
    return handleApiError(err);
  }
}

async function runPOST(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'grn', 'edit');
    const { id } = await context.params;

    const [grn] = await d1Query('SELECT id FROM grn_receipts WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (!grn) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    const categoryRaw = String(formData.get('category') ?? 'ORIGINAL_MRN');
    const category = CATEGORIES.has(categoryRaw) ? categoryRaw : 'ORIGINAL_MRN';
    const invoiceIdRaw = formData.get('invoiceId');
    let invoiceId: string | null = null;
    if (invoiceIdRaw) {
      invoiceId = String(invoiceIdRaw);
      const [invoice] = await d1Query('SELECT id, status FROM supplier_invoices WHERE id = ? AND companyId = ?', [invoiceId, user.companyId]);
      if (!invoice) return NextResponse.json({ error: 'Linked invoice not found' }, { status: 400 });
      if (invoice.status === 'CANCELLED') return NextResponse.json({ error: 'Cancelled invoice documents are read-only' }, { status: 409 });
    }

    if (!file) return NextResponse.json({ error: 'Missing file' }, { status: 400 });
    if (file.size <= 0 || file.size > MAX_SIZE) {
      return NextResponse.json({ error: 'File too large (max 15MB)' }, { status: 400 });
    }

    const ext = path.extname(file.name).toLowerCase();
    if (!ALLOWED_EXT[ext]) {
      return NextResponse.json({ error: 'Only JPG, JPEG, PNG, WEBP, PDF allowed' }, { status: 400 });
    }

    const buf = Buffer.from(await file.arrayBuffer());
    if (!validFileContent(ext, buf)) {
      return NextResponse.json({ error: 'File content does not match its extension' }, { status: 400 });
    }
    const sha256 = crypto.createHash('sha256').update(buf).digest('hex');

    // Duplicate attachment detection (same content for the same receipt).
    const [duplicate] = await d1Query('SELECT id FROM receipt_attachments WHERE grnId = ? AND companyId = ? AND sha256 = ?', [id, user.companyId, sha256]);
    if (duplicate) {
      return NextResponse.json({ error: 'This file is already attached to this receipt' }, { status: 409 });
    }

    const key = documentKey(user.companyId, 'mrn', file.name);
    await putObject(key, buf, ext);

    const attachmentId = `att_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    try {
      await d1Run(
        `INSERT INTO receipt_attachments
           (id, companyId, grnId, invoiceId, category, fileName, storedPath, mimeType, sizeBytes, sha256, uploadedBy, uploadedByName)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [attachmentId, user.companyId, id, invoiceId, category, file.name.slice(0, 255),
         key, ALLOWED_EXT[ext], buf.length, sha256, user.id, user.name]
      );
    } catch (e) {
      await removeObject(key).catch(() => {});
      throw e;
    }

    return NextResponse.json({
      id: attachmentId, category, invoiceId, fileName: file.name, mimeType: ALLOWED_EXT[ext],
      sizeBytes: buf.length, sha256, url: `/api/files/${key}`,
    }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

async function runDELETE(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'grn', 'delete');
    const { id } = await context.params;
    const attachmentId = request.nextUrl.searchParams.get('attachmentId');
    if (!attachmentId) return NextResponse.json({ error: 'attachmentId is required' }, { status: 400 });
    const [row] = await d1Query<any>('SELECT id, storedPath, invoiceId FROM receipt_attachments WHERE id = ? AND grnId = ? AND companyId = ?', [attachmentId, id, user.companyId]);
    if (!row) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    if (row.invoiceId) {
      const [invoice] = await d1Query('SELECT id, status FROM supplier_invoices WHERE id = ? AND companyId = ?', [row.invoiceId, user.companyId]);
      if (invoice?.status === 'CANCELLED') return NextResponse.json({ error: 'Cancelled invoice documents are read-only' }, { status: 409 });
    }
    await d1Run('DELETE FROM receipt_attachments WHERE id = ? AND companyId = ?', [attachmentId, user.companyId]);
    const [r1] = await d1Query<any>('SELECT id FROM receipt_attachments WHERE storedPath=? AND companyId=? LIMIT 1',[row.storedPath,user.companyId]).catch(()=>[null]);
    const [r2] = await d1Query<any>('SELECT id FROM transaction_documents WHERE storedPath=? AND companyId=? LIMIT 1',[row.storedPath,user.companyId]).catch(()=>[null]);
    const [r3] = await d1Query<any>('SELECT id FROM gate_entry_attachments WHERE storedPath=? AND companyId=? LIMIT 1',[row.storedPath,user.companyId]).catch(()=>[null]);
    if (!r1 && !r2 && !r3) await removeObject(String(row.storedPath)).catch(() => {});
    await d1Run(`INSERT INTO audit_logs (id, companyId, userId, userName, action, module, details, ipAddress) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [`aud_${Date.now()}`, user.companyId, user.id, user.name, 'DELETE_ATTACHMENT', 'grn', JSON.stringify({attachmentId, grnId:id, fileName: row.fileName}), request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown']
    ).catch(()=>{});
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
export const DELETE=tenantHandler(runDELETE)
