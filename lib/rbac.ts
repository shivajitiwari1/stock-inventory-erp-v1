import { NextRequest, NextResponse } from 'next/server';
import { context } from './controlDb';

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  permissions: Record<string, Record<string, boolean>> | null;
  companyId: string;
  portal: 'platform' | 'tenant';
}

export async function getAuthUser(request: NextRequest): Promise<AuthUser> {
  const {user}=context();
  if(!request || user.portal!=='tenant') throw new HttpError(401,'Unauthorized');
  return user;
}

// The role editor exposes only view/add/edit/approve/delete. Workflow-style
// actions raised by tenantHandler (body.action) or handlers must derive from
// those stored keys so a non-admin role can be granted them at all.
const ACTION_ALIASES: Record<string, string> = {
  post: 'edit',
  submit: 'edit',
  cancel: 'edit',
  issue: 'edit',
  dispatch: 'edit',
  receive: 'edit',
  reject: 'approve',
  reverse: 'approve',
};

export function can(user: AuthUser, page: string, action: string = 'view'): boolean {
  if(user.portal!=='tenant')return false;
  if (user.role === 'ADMIN') return true;
  const pagePerms = user.permissions?.[page];
  if (!pagePerms?.view) return false;
  if (action === 'view' || Boolean(pagePerms?.[action])) return true;
  const alias = ACTION_ALIASES[action];
  return Boolean(alias && pagePerms?.[alias]);
}

export function requirePermission(user: AuthUser, page: string, action: string = 'view'): void {
  if (!can(user, page, action)) throw new HttpError(403, 'Forbidden');
}

export function handleApiError(err: unknown): NextResponse {
  if (err instanceof HttpError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  const status = (err as { status?: unknown } | null)?.status;
  if (typeof status === 'number' && status >= 400 && status < 600) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Request failed' },
      { status }
    );
  }
  const pg = err as { code?: string; message?: string; detail?: string; constraint?: string };
  console.error('API error:', pg?.code ?? 'unknown', pg?.message ?? '', pg?.detail ?? '', pg?.constraint ?? '');
  return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
}

export function parsePagination(searchParams: URLSearchParams): { page: number; pageSize: number; offset: number } {
  const page = Math.max(1, Math.floor(Number(searchParams.get('page') ?? 1)) || 1);
  const pageSize = Math.min(100, Math.max(1, Math.floor(Number(searchParams.get('pageSize') ?? 25)) || 25));
  return { page, pageSize, offset: (page - 1) * pageSize };
}

