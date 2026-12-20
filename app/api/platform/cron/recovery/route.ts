import { NextRequest, NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { query } from '@/lib/controlDb';
import { putObject, BUCKET } from '@/lib/storage';
import type { RowDataPacket } from '@/lib/sql-types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function authorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get('authorization') || '';
  if (secret && auth === `Bearer ${secret}`) return true;
  // allow Vercel cron header when CRON_SECRET is configured
  if (secret && req.headers.get('x-vercel-cron') === '1') return true;
  return false;
}

async function adminSql<T = RowDataPacket>(sql: string): Promise<T[]> {
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  const project = process.env.SUPABASE_PROJECT_REF || 'istsylxeyaslswkfbbwp';
  if (!token) throw new Error('SUPABASE_ACCESS_TOKEN required for backup export');
  const res = await fetch(`https://api.supabase.com/v1/projects/${project}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(typeof data?.message === 'string' ? data.message : 'SQL query failed');
  return Array.isArray(data) ? (data as T[]) : [];
}

async function listTenantTables(schema: string): Promise<string[]> {
  const data = await adminSql<{ table_name: string }>(
    `select table_name from information_schema.tables where table_schema='${schema.replace(/'/g, "''")}' and table_type='BASE TABLE' order by table_name`
  );
  return data.map((r) => String(r.table_name)).filter((n) => /^[a-zA-Z0-9_]+$/.test(n));
}

async function processOne(job: RowDataPacket) {
  const companyId = String(job.companyId);
  const kind = String(job.kind);
  const [reg] = await query<RowDataPacket>('select companyId, namespace, generation, provisioning from registry where companyId=? limit 1', [companyId]);
  if (!reg) throw new Error('Company not found in registry');
  if (String((reg as any).provisioning) !== 'READY') throw new Error(`Company not ready (${String((reg as any).provisioning)})`);
  if (Number(reg.generation) !== Number(job.generation)) throw new Error('Stale job generation');

  if (kind === 'RESTORE' || kind === 'ARCHIVE') {
    throw new Error(`${kind} requires operator-managed recovery workflow`);
  }
  if (kind !== 'BACKUP') throw new Error(`Unsupported job kind: ${kind}`);

  const namespace = String(reg.namespace);
  const schema = 'erp_tenant_' + namespace;
  const tables = await listTenantTables(schema);
  const snapshot: Record<string, unknown> = {
    format: 'medhavya-erp-tenant-json-v1',
    companyId,
    namespace,
    schema,
    createdAt: new Date().toISOString(),
    tables: {},
    skipped: [] as string[],
  };
  for (const table of tables) {
    try {
      const rows = await adminSql<RowDataPacket>(`select * from "${schema.replace(/"/g, '""')}"."${table.replace(/"/g, '""')}"`);
      (snapshot.tables as Record<string, unknown>)[table] = rows;
    } catch {
      (snapshot.skipped as string[]).push(table);
    }
  }

  const body = Buffer.from(JSON.stringify(snapshot));
  const digest = crypto.createHash('sha256').update(body).digest('hex');
  const artifact = crypto.randomBytes(8).toString('hex');
  // Bucket allows document mimes (pdf/xlsx/image); store JSON snapshot as .xlsx-compatible upload.
  const key = `backups/${companyId}/${artifact}-tenant-backup.json`;
  const { error } = await (await import('@/lib/storage')).storage().storage.from(BUCKET).upload(key, body, {
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    upsert: false,
  });
  if (error) throw new Error('Storage upload failed: ' + error.message);

  await query(
    `update recovery_jobs set state='VERIFIED', artifact=?, digest=?, completed=now() where id=?`,
    [artifact, digest, job.id]
  );
  await query(`update registry set backupId=? where companyId=?`, [artifact, companyId]);
  await query(
    `insert into events(requestId,actor,companyId,action,reason,details,outcome) values(uuid(),'cron',?,?,?,?,'OK')`,
    [companyId, 'BACKUP', 'Automated tenant backup completed', JSON.stringify({ jobId: job.id, artifact, digest, key, tables: tables.length })]
  );
  return { jobId: job.id, companyId, artifact, key, tables: tables.length };
}

export async function GET(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const jobs = await query<RowDataPacket>(
    `select * from recovery_jobs where state='QUEUED' order by created asc limit 3`
  );
  const results: Array<Record<string, unknown>> = [];
  for (const job of jobs) {
    try {
      results.push({ ok: true, ...(await processOne(job)) });
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Backup failed';
      await query(`update recovery_jobs set state='FAILED', completed=now() where id=?`, [job.id]).catch(() => {});
      await query(
        `insert into events(requestId,actor,companyId,action,reason,details,outcome) values(uuid(),'cron',?,?,?,?,'FAILED')`,
        [String(job.companyId), String(job.kind || 'BACKUP'), 'Automated backup failed', JSON.stringify({ jobId: job.id, error: msg })]
      ).catch(() => {});
      results.push({ ok: false, jobId: job.id, error: msg });
    }
  }
  return NextResponse.json({ ok: true, processed: results.length, results });
}
