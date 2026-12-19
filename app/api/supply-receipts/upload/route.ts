import {tenantHandler} from '@/lib/tenantHandler';
import {context} from '@/lib/controlDb';
import {documentKey, putObject, removeObject, validFileContent} from '@/lib/storage';
import { NextRequest, NextResponse } from 'next/server';
import { d1Run } from '@/lib/d1';

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.jpg', '.jpeg', '.png']);
// IDs are alphanumeric (timestamp + random suffix) - no slashes or dots allowed
const RECEIPT_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

async function runPOST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    const receiptId = formData.get('receiptId') as string | null;

    if (!file || !receiptId) {
      return NextResponse.json({ error: 'Missing file or receiptId' }, { status: 400 });
    }

    if (!RECEIPT_ID_PATTERN.test(receiptId)) {
      return NextResponse.json({ error: 'Invalid receiptId' }, { status: 400 });
    }

    const ext = (file.name.match(/\.[A-Za-z0-9]+$/)?.[0] ?? '').toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return NextResponse.json({ error: 'Only PDF, JPG, PNG allowed' }, { status: 400 });
    }

    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json({ error: 'File too large (max 10MB)' }, { status: 400 });
    }

    const buf = Buffer.from(await file.arrayBuffer());
    if (!validFileContent(ext, buf)) {
      return NextResponse.json({ error: 'File content does not match an allowed type' }, { status: 400 });
    }

    const companyId = String(context().company.id);
    const key = documentKey(companyId, 'receipts', file.name);
    await putObject(key, buf, ext);

    const url = `/api/files/${key}`;
    const result = await d1Run('UPDATE supply_receipts SET receiptFile = ? WHERE id = ? AND companyId = ?', [url, receiptId, companyId]);
    if (!result.changes) {
      await removeObject(key);
      return NextResponse.json({ error: 'Receipt not found' }, { status: 404 });
    }

    return NextResponse.json({ filePath: url });
  } catch (error) {
    console.error('Upload error:', error instanceof Error ? error.message : 'unknown');
    return NextResponse.json({ error: 'Upload failed' }, { status: 500 });
  }
}

export const POST=tenantHandler(runPOST)
