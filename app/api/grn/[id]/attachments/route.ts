import {tenantHandler} from '@/lib/tenantHandler';
import {documentKey, putObject, validFileContent} from '@/lib/storage';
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

    const attachments = await d1Query(
      `SELECT id, category, fileName, storedPath, mimeType, sizeBytes, sha256, uploadedByName, createdAt
       FROM receipt_attachments WHERE grnId = ? AND companyId = ? ORDER BY createdAt DESC`,
      [id, user.companyId]
    );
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
    const [duplicate] = await d1Query('SELECT id FROM receipt_attachments WHERE grnId = ? AND sha256 = ?', [id, sha256]);
    if (duplicate) {
      return NextResponse.json({ error: 'This file is already attached to this receipt' }, { status: 409 });
    }

    const key = documentKey(user.companyId, 'mrn', file.name);
    await putObject(key, buf, ext);

    const attachmentId = `att_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    await d1Run(
      `INSERT INTO receipt_attachments
         (id, companyId, grnId, category, fileName, storedPath, mimeType, sizeBytes, sha256, uploadedBy, uploadedByName)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [attachmentId, user.companyId, id, category, file.name.slice(0, 255),
       key, ALLOWED_EXT[ext], buf.length, sha256, user.id, user.name]
    );

    return NextResponse.json({
      id: attachmentId, category, fileName: file.name, mimeType: ALLOWED_EXT[ext],
      sizeBytes: buf.length, sha256, url: `/api/files/${key}`,
    }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
