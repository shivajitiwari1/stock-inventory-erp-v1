import {tenantHandler} from '@/lib/tenantHandler';
import {storageRootPath} from '@/lib/controlDb';
import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { d1Query, d1Run } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';

type RouteContext = { params: Promise<{ id: string }> };

const ALLOWED: Record<string, { mime: string; sig: number[] | 'riff' }> = {
  '.jpg': { mime: 'image/jpeg', sig: [0xff, 0xd8, 0xff] },
  '.jpeg': { mime: 'image/jpeg', sig: [0xff, 0xd8, 0xff] },
  '.png': { mime: 'image/png', sig: [0x89, 0x50, 0x4e, 0x47] },
  '.webp': { mime: 'image/webp', sig: 'riff' },
  '.pdf': { mime: 'application/pdf', sig: [0x25, 0x50, 0x44, 0x46] },
};
const CATEGORIES = new Set(['ORIGINAL_MRN', 'SUPPLIER_INVOICE', 'DELIVERY_CHALLAN', 'GATE_ENTRY', 'MATERIAL_PHOTO', 'QUALITY_REPORT']);
const MAX_SIZE = 15 * 1024 * 1024;

function storageRoot(): string {
  return storageRootPath();
}

function matchesSignature(ext: string, buf: Buffer): boolean {
  const spec = ALLOWED[ext];
  if (!spec) return false;
  if (spec.sig === 'riff') {
    return buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';
  }
  if (buf.length < spec.sig.length) return false;
  return spec.sig.every((b, i) => buf[i] === b);
}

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
    if (!ALLOWED[ext]) {
      return NextResponse.json({ error: 'Only JPG, JPEG, PNG, WEBP, PDF allowed' }, { status: 400 });
    }

    const buf = Buffer.from(await file.arrayBuffer());
    if (!matchesSignature(ext, buf)) {
      return NextResponse.json({ error: 'File content does not match its extension' }, { status: 400 });
    }
    const sha256 = crypto.createHash('sha256').update(buf).digest('hex');

    // Duplicate attachment detection (same content for the same receipt).
    const [duplicate] = await d1Query('SELECT id FROM receipt_attachments WHERE grnId = ? AND sha256 = ?', [id, sha256]);
    if (duplicate) {
      return NextResponse.json({ error: 'This file is already attached to this receipt' }, { status: 409 });
    }

    const safeBase = path.basename(file.name, ext).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 60) || 'receipt';
    const storedName = `${sha256.slice(0, 16)}-${safeBase}${ext}`;
    const relDir = path.posix.join('mrn', id);
    const absDir = path.join(storageRoot(), 'mrn', id);
    fs.mkdirSync(absDir, { recursive: true });
    fs.writeFileSync(path.join(absDir, storedName), buf, { mode: 0o600 });

    const attachmentId = `att_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    await d1Run(
      `INSERT INTO receipt_attachments
         (id, companyId, grnId, category, fileName, storedPath, mimeType, sizeBytes, sha256, uploadedBy, uploadedByName)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [attachmentId, user.companyId, id, category, file.name.slice(0, 255),
       path.posix.join(relDir, storedName), ALLOWED[ext].mime, buf.length, sha256, user.id, user.name]
    );

    return NextResponse.json({
      id: attachmentId, category, fileName: file.name, mimeType: ALLOWED[ext].mime,
      sizeBytes: buf.length, sha256, url: `/api/files/${relDir}/${storedName}`,
    }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
