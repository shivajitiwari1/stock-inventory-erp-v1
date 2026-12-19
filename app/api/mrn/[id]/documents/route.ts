import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
import { documentKey, putObject, removeObject, validFileContent } from '@/lib/storage';
import { newId } from '@/services/stockService';
import path from 'path';

async function runGET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'mrn', 'view');
    const { id } = await params;

    const [mrn] = await d1Query('SELECT id FROM mrn_receipts WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (!mrn.length) return NextResponse.json({ error: 'MRN not found' }, { status: 404 });

    const docs = await d1Query('SELECT * FROM mrn_documents WHERE mrnId = ? ORDER BY uploadedAt', [id]);
    return NextResponse.json(docs);
  } catch (err) {
    return handleApiError(err);
  }
}

async function runPOST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'mrn', 'add');
    const { id } = await params;

    const [mrn] = await d1Query('SELECT id FROM mrn_receipts WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (!mrn.length) return NextResponse.json({ error: 'MRN not found' }, { status: 404 });

    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    if (!file) return NextResponse.json({ error: 'File is required' }, { status: 400 });

    // Validate file type
    const allowedTypes = ['application/pdf', 'image/jpeg', 'image/png', 'image/tiff'];
    const ext = path.extname(file.name).toLowerCase();
    const buffer = Buffer.from(await file.arrayBuffer());
    if (!allowedTypes.includes(file.type) || !validFileContent(ext, buffer)) {
      return NextResponse.json({ error: 'Only PDF, JPEG, PNG, TIFF files allowed' }, { status: 400 });
    }

    // Validate file size (max 10MB)
    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json({ error: 'File size must be less than 10MB' }, { status: 400 });
    }

    // Store in the private Supabase bucket, company-scoped key.
    const filePath = documentKey(user.companyId, 'mrn', file.name);
    await putObject(filePath, buffer, ext);

    // Save document record
    const docId = newId('mrndoc');
    await d1Query(
      `INSERT INTO mrn_documents (id, mrnId, fileName, filePath, fileSize, mimeType, uploadedBy)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [docId, id, file.name, filePath, file.size, file.type, user.id]
    );

    return NextResponse.json({
      id: docId,
      mrnId: id,
      fileName: file.name,
      fileSize: file.size,
      mimeType: file.type,
      uploadedBy: user.id,
      uploadedAt: new Date().toISOString()
    }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

async function runDELETE(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'mrn', 'delete');

    const docId = request.nextUrl.searchParams.get('docId');
    if (!docId) return NextResponse.json({ error: 'docId query parameter required' }, { status: 400 });

    const [doc] = await d1Query(
      `SELECT d.* FROM mrn_documents d
       JOIN mrn_receipts m ON m.id = d.mrnId
       WHERE d.id = ? AND m.companyId = ?`,
      [docId, user.companyId]
    );
    if (!doc.length) return NextResponse.json({ error: 'Document not found' }, { status: 404 });

    // Delete file
    try {
      await removeObject(doc[0].filePath);
    } catch {
      // File may not exist, continue
    }

    // Delete record
    await d1Query('DELETE FROM mrn_documents WHERE id = ?', [docId]);

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
export const DELETE=tenantHandler(runDELETE)