import {tenantHandler} from '@/lib/tenantHandler';
import {storageRootPath} from '@/lib/controlDb';
import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { d1Run } from '@/lib/d1';

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.jpg', '.jpeg', '.png']);
// IDs are alphanumeric (timestamp + random suffix) - no slashes or dots allowed
const RECEIPT_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

// Magic-byte signatures for allowed types (content is untrusted).
const SIGNATURES: Record<string, number[]> = {
  '.pdf': [0x25, 0x50, 0x44, 0x46], // %PDF
  '.jpg': [0xff, 0xd8, 0xff],
  '.jpeg': [0xff, 0xd8, 0xff],
  '.png': [0x89, 0x50, 0x4e, 0x47],
};

function storageRoot(): string {
  return storageRootPath();
}

function hasValidSignature(ext: string, buf: Buffer): boolean {
  const sig = SIGNATURES[ext];
  if (!sig) return false;
  if (buf.length < sig.length) return false;
  return sig.every((byte, i) => buf[i] === byte);
}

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

    const ext = path.extname(file.name).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return NextResponse.json({ error: 'Only PDF, JPG, PNG allowed' }, { status: 400 });
    }

    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json({ error: 'File too large (max 10MB)' }, { status: 400 });
    }

    const buf = Buffer.from(await file.arrayBuffer());
    if (!hasValidSignature(ext, buf)) {
      return NextResponse.json({ error: 'File content does not match an allowed type' }, { status: 400 });
    }

    const dir = path.join(storageRoot(), 'receipts');
    fs.mkdirSync(dir, { recursive: true });
    const filename = `${receiptId}${ext}`;
    fs.writeFileSync(path.join(dir, filename), buf, { mode: 0o600 });

    const url = `/api/files/receipts/${filename}`;
    await d1Run('UPDATE supply_receipts SET receiptFile = ? WHERE id = ?', [url, receiptId]);

    return NextResponse.json({ filePath: url });
  } catch (error) {
    console.error('Upload error:', error instanceof Error ? error.message : 'unknown');
    return NextResponse.json({ error: 'Upload failed' }, { status: 500 });
  }
}

export const POST=tenantHandler(runPOST)
