/** Client-side orchestration for manual DMR create. Server RBAC remains authoritative. */
export interface SavedDmrDraft { id: string; docNo: string }
export interface DmrCreateResult extends SavedDmrDraft { status: 'DRAFT' | 'SUBMITTED' }
export class DmrSaveError extends Error {
  constructor(message: string, readonly fieldErrors?: Record<string, string>, readonly creationUncertain = false) {
    super(message);
    this.name = 'DmrSaveError';
  }
}
interface Options {
  payload: Record<string, unknown>;
  submit: boolean;
  files: readonly File[];
  category: string;
  canEdit: boolean;
  existingDraft: SavedDmrDraft | null;
  onSavedDraft: (draft: SavedDmrDraft) => void;
  onUploaded: (file: File) => void;
  request?: typeof fetch;
}
const json = (payload: unknown): RequestInit => ({
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload),
});
const bodyOf = async (res: Response): Promise<Record<string, unknown>> => {
  const value: unknown = await res.json().catch(() => ({}));
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
};
const messageOf = (body: Record<string, unknown>, fallback: string) =>
  typeof body.error === 'string' ? body.error : fallback;
const uncertain = () => new DmrSaveError('The create result is unknown. Close this form, refresh the DMR register and verify whether a record was created before creating another.', undefined, true);

export async function createDmrWithAttachments(options: Options): Promise<DmrCreateResult> {
  const { payload, submit, files, category, canEdit, existingDraft, onSavedDraft, onUploaded, request = fetch } = options;
  // The existing documents and workflow submit endpoints both require edit.
  // Preserve the add-only no-attachment create/submit path.
  if (!canEdit && (files.length > 0 || (existingDraft && submit))) {
    throw new DmrSaveError('DMR edit permission is required to upload attachments or submit an existing draft.');
  }
  let draft = existingDraft;
  if (draft) {
    // On retry, check the live workflow state before sending another mutation.
    // This also covers a prior submit response that could not be reconciled.
    const current = await request('/api/dmr/entries/' + encodeURIComponent(draft.id), { cache: 'no-store' });
    if (!current.ok) throw new DmrSaveError('Could not verify the existing DMR status. Reopen the saved record before retrying.');
    const state = (await bodyOf(current)).status;
    if (state === 'SUBMITTED' && files.length === 0) return { ...draft, status: 'SUBMITTED' };
    if (state !== 'DRAFT') throw new DmrSaveError('The existing DMR is no longer a draft. Reopen it to verify its workflow status.');
  }
  if (!draft) {
    const deferSubmit = files.length > 0;
    let res: Response;
    try {
      res = await request('/api/dmr/entries', json({ ...payload, submit: submit && !deferSubmit }));
    } catch {
      // No idempotency key on this existing API: never assume a transport failure
      // means that the transaction was rolled back.
      throw uncertain();
    }
    const body = await bodyOf(res);
    if (!res.ok) {
      if (res.status >= 500 || res.status === 408) throw uncertain();
      const fieldErrors = body.fieldErrors as Record<string, string> | undefined;
      throw new DmrSaveError(messageOf(body, 'Save failed'), fieldErrors);
    }
    const expectedStatus = submit && !deferSubmit ? 'SUBMITTED' : 'DRAFT';
    if (typeof body.id !== 'string' || !body.id.trim() || typeof body.docNo !== 'string' ||
        body.status !== expectedStatus) throw uncertain();
    const created: DmrCreateResult = { id: body.id, docNo: body.docNo, status: expectedStatus };
    if (!deferSubmit) return created;
    draft = { id: created.id, docNo: created.docNo };
    // Persist identity before beginning any non-atomic attachment requests.
    onSavedDraft(draft);
  }

  for (const file of files) {
    const fd = new FormData();
    fd.append('entityType', 'dmr');
    fd.append('entityId', draft.id);
    fd.append('category', category);
    fd.append('file', file);
    const res = await request('/api/documents', { method: 'POST', body: fd });
    if (!res.ok) {
      const body = await bodyOf(res);
      // Existing server verifies SHA-256 scoped to this company/entity/id.
      // An identical file may already exist after a lost upload response.
      if (!(res.status === 409 && body.error === 'This file is already attached to this record')) {
        throw new DmrSaveError(messageOf(body, 'Attachment upload failed for ' + file.name));
      }
    }
    onUploaded(file);
  }
  if (!submit) return { ...draft, status: 'DRAFT' };

  // Never submit until every queued file has been confirmed attached.
  const entryUrl = '/api/dmr/entries/' + encodeURIComponent(draft.id);
  let response: Response | undefined;
  try { response = await request(entryUrl, json({ action: 'submit' })); } catch { /* reconcile below */ }
  if (response?.ok) return { ...draft, status: 'SUBMITTED' };
  if (!response || response.status >= 500 || response.status === 409) {
    // If the submit response was lost, reconcile rather than blindly fail.
    try {
      const current = await request(entryUrl, { cache: 'no-store' });
      if (current.ok && (await bodyOf(current)).status === 'SUBMITTED') return { ...draft, status: 'SUBMITTED' };
    } catch { /* user can verify the actual status */ }
  }
  const detail = response ? await bodyOf(response) : {};
  throw new DmrSaveError(messageOf(detail, 'Submission could not be confirmed. Verify the record status before retrying.'));
}
