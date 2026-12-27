import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import path from 'path';
import { d1Query } from '@/lib/d1';
import { getAuthUser, handleApiError } from '@/lib/rbac';
import { downloadObject, mimeFor, ownsKey, signedUrl } from '@/lib/storage';

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.jpg', '.jpeg', '.png', '.webp', '.tif', '.tiff', '.xlsx', '.csv']);

/**
 * Authorized download of privately stored documents (Supabase Storage,
 * private bucket). Object keys are company-scoped and every request is
 * checked against the owning company before a signed URL / stream is issued.
 */
async function runGET(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  try {
    const { path: segments } = await params;
    const key = segments.join('/');
    if (segments.some((x) => !/^[A-Za-z0-9_.-]+$/.test(x) || x.startsWith('.'))) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    const user = await getAuthUser(request);
    if (!ownsKey(user.companyId, key)) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const ext = path.extname(key).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    let downloadName = path.basename(key).replace(/[^a-zA-Z0-9._-]/g, '_');
    const uploadName = (value: unknown) => {
      const base = path.basename(String(value || '')).replace(/[^a-zA-Z0-9._-]/g, '_');
      return base && base !== '.' && base !== '..' ? base : null;
    };
    const prefix = segments[1];
    if (prefix === 'receipts') {
      const [receipt] = await d1Query('select id from supply_receipts where receiptFile = ? and companyId = ?', ['/api/files/' + key, user.companyId]);
      if (!receipt) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    } else if (prefix === 'mrn') {
      const [attachment] = await d1Query('SELECT id FROM receipt_attachments WHERE storedPath = ? AND companyId = ?', [key, user.companyId]);
      const [mrnDoc] = attachment
        ? [null]
        : await d1Query('SELECT d.id FROM mrn_documents d JOIN mrn_receipts m ON m.id = d.mrnId WHERE d.filePath = ? AND m.companyId = ?', [key, user.companyId]);
      if (!attachment && !mrnDoc) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    } else if (prefix === 'ocr') {
      const [doc] = await d1Query('SELECT id FROM ocr_documents WHERE storedPath = ? AND companyId = ?', [key, user.companyId]);
      if (!doc) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    } else if (prefix === 'gate-entry') {
      const [doc] = await d1Query('SELECT id FROM gate_entry_attachments WHERE storedPath = ? AND companyId = ?', [key, user.companyId]);
      if (!doc) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    } else if (prefix) {
      // Generic transaction documents (supplier-invoice/po/dmr/etc.) stored under company-scoped keys.
      const [doc] = await d1Query<{ id: string; fileName?: string | null }>('SELECT id, fileName FROM transaction_documents WHERE storedPath = ? AND companyId = ?', [key, user.companyId]).catch(() => [null]);
      const [legacyGate] = doc ? [null] : await d1Query('SELECT id FROM gate_entry_attachments WHERE storedPath = ? AND companyId = ?', [key, user.companyId]).catch(() => [null]);
      if (!doc && !legacyGate) return NextResponse.json({ error: 'Not found' }, { status: 404 });
      downloadName = uploadName(doc?.fileName) ?? downloadName;
    } else {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    // Optional short-lived signed URL (for large files / direct downloads).
    if (request.nextUrl.searchParams.get('signed') === '1') {
      return NextResponse.json({ url: await signedUrl(key, 60), expiresIn: 60 }, { headers: { 'Cache-Control': 'private, no-store' } });
    }

    const { data } = await downloadObject(key);
    return new NextResponse(new Uint8Array(data), {
      headers: {
        'Content-Type': mimeFor(ext),
        'Content-Length': String(data.length),
        'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': `inline; filename="${downloadName}"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
