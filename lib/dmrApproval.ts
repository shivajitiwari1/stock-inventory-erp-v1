/** Creator, last editor and submitter cannot act as their own checker. */
export function isDmrMaker(entry: { createdBy?: unknown; updatedBy?: unknown; submittedBy?: unknown }, actorId: string): boolean {
  return [entry.createdBy, entry.updatedBy, entry.submittedBy].some(id => id != null && String(id) === actorId);
}
