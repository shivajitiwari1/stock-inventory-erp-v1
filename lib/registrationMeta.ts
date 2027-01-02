/**
 * Registration review metadata stored in platform.registrations.notes.
 *
 * The production runtime role cannot alter platform tables, so the project
 * name chosen during public registration is kept alongside reviewer notes as
 * JSON in the existing notes column. Legacy rows with plain-text notes or
 * NULL fall back to the company name, matching the provisioning fallback.
 */
export interface RegistrationMeta {
  projectName: string;
  reviewNote: string | null;
}

export function encodeRegistrationMeta(projectName: string, reviewNote?: string | null): string {
  const meta: RegistrationMeta = {
    projectName: projectName.trim(),
    reviewNote: typeof reviewNote === 'string' && reviewNote.trim() ? reviewNote.trim() : null,
  };
  return JSON.stringify(meta);
}

export function decodeRegistrationMeta(notes: unknown): RegistrationMeta | null {
  if (typeof notes !== 'string') return null;
  const raw = notes.trim();
  if (!raw.startsWith('{')) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<RegistrationMeta>;
    if (!parsed || typeof parsed !== 'object') return null;
    const projectName = typeof parsed.projectName === 'string' ? parsed.projectName.trim() : '';
    if (!projectName) return null;
    const reviewNote = typeof parsed.reviewNote === 'string' && parsed.reviewNote.trim()
      ? parsed.reviewNote.trim()
      : null;
    return { projectName, reviewNote };
  } catch {
    return null;
  }
}

/** Initial project name for a registration, falling back to the company name. */
export function registrationProjectName(notes: unknown, companyName: unknown): string {
  const meta = decodeRegistrationMeta(notes);
  if (meta) return meta.projectName;
  const fallback = typeof companyName === 'string' ? companyName.trim() : '';
  return fallback || 'Project';
}
