import crypto from 'node:crypto';
import { config, query, tenantDB, transaction } from '@/lib/controlDb';
import { backupKey, downloadObject, putObject, vaultKey } from '@/lib/storage';
import type { RowDataPacket } from '@/lib/sql-types';

/**
 * Company backup, archive and restore.
 *
 * BACKUP   writes two encrypted objects, reads both back and only then reports VERIFIED:
 *            .vault     every table except short-lived session secrets (disaster recovery)
 *            .portable  business data without credentials (Company Backup / Export)
 * ARCHIVE  is a backup of a suspended company with a deletion request; access stays
 *          closed and recovery stays possible for at least six calendar months.
 * RESTORE  proves the archived company still matches its vault, then returns it to
 *          SUSPENDED so an administrator can reactivate it.
 * Attachments stay in the document bucket; nothing here deletes company data.
 */
const SESSION_TABLES = new Set(['password_resets', 'user_sessions', 'email_verifications']);
const NOT_PORTABLE = new Set([...SESSION_TABLES, 'users', 'app_settings', 'schema_migrations', 'audit_logs', 'tenant_marker', 'ocr_jobs', 'idempotency_keys']);

type TableData = { rows: number; sha: string; json: string };
const sha = (data: crypto.BinaryLike) => crypto.createHash('sha256').update(data).digest('hex');

/** Backups are only readable with the SESSION_SECRET that wrote them; keep a copy of it. */
const wrappingKey = () => crypto.createHash('sha256').update('erp-backup:' + config().key).digest();

export function seal(plain: Buffer): Buffer {
  const nonce = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', wrappingKey(), nonce);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), body]);
}
export function unseal(data: Buffer): Buffer {
  const decipher = crypto.createDecipheriv('aes-256-gcm', wrappingKey(), data.subarray(0, 12));
  decipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]);
}

/** Six calendar months after the given moment, never earlier. */
export function purgeDate(from: Date): Date {
  const due = new Date(from);
  const day = due.getUTCDate();
  due.setUTCDate(1);
  due.setUTCMonth(due.getUTCMonth() + 7, 0);
  due.setUTCDate(Math.min(day, due.getUTCDate()));
  if (due.getUTCDate() < day) due.setUTCDate(due.getUTCDate() + 1);
  return due;
}

/** One consistent read of every table. PostgreSQL writes the JSON, so decimals stay exact. */
async function readTables(companyId: string, namespace: string): Promise<{ tables: Map<string, TableData>; users: string }> {
  const db = await tenantDB(companyId, namespace);
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query('set transaction isolation level repeatable read');
    const names = (await query<{ tablename: string }>(
      "select tablename from pg_catalog.pg_tables where schemaname = ? order by tablename",
      ['erp_tenant_' + namespace], conn,
    )).map((row) => String(row.tablename)).filter((name) => !SESSION_TABLES.has(name));
    if (!names.includes('tenant_marker') || names.some((name) => !/^\w+$/.test(name))) throw new Error('Unexpected company schema');
    const tables = new Map<string, TableData>();
    for (const name of names) {
      const [row] = await query<{ n: number; data: string }>(
        "select count(*) as n, coalesce(json_agg(src order by src::text), '[]')::text as data from ?? src", [name], conn);
      tables.set(name, { rows: Number(row.n), sha: sha(row.data), json: row.data });
    }
    const [users] = await query<{ data: string }>(
      "select coalesce(json_agg(src), '[]')::text as data from (select id, name, email, role, status from users) src", [], conn);
    await conn.commit();
    return { tables, users: users.data };
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

async function writeVerified(key: string, sealed: Buffer, companyId: string): Promise<void> {
  await putObject(key, sealed, '.xlsx'); // The bucket only accepts document types.
  const { data } = await downloadObject(key);
  if (sha(data) !== sha(sealed) || JSON.parse(unseal(data).toString()).tenant !== companyId) {
    throw new Error('Backup could not be read back');
  }
}

async function createBackup(companyId: string, namespace: string) {
  const { tables, users } = await readTables(companyId, namespace);
  const body = (include: (name: string) => boolean, extra: string[] = []) =>
    '{' + [...[...tables].filter(([name]) => include(name)).map(([name, table]) => JSON.stringify(name) + ':' + table.json), ...extra].join(',') + '}';
  const head = { tenant: companyId, namespace, created: new Date().toISOString() };
  const fingerprint = Object.fromEntries([...tables].map(([name, table]) => [name, [table.rows, table.sha]]));
  const wrap = (rows: string, extra = {}) => Buffer.from(JSON.stringify({ ...head, ...extra }).slice(0, -1) + ',"rows":' + rows + '}');

  const artifact = crypto.randomBytes(8).toString('hex');
  const vault = seal(wrap(body(() => true), { format: 'erp-vault-v2', fingerprint }));
  await writeVerified(vaultKey(companyId, artifact), vault, companyId);
  await writeVerified(backupKey(companyId, artifact),
    seal(wrap(body((name) => !NOT_PORTABLE.has(name), ['"users":' + users]), { format: 'erp-export-v2' })), companyId);
  return { artifact, digest: sha(vault), tables: tables.size };
}

async function verifyArchive(companyId: string, namespace: string, artifact: string, digest: string): Promise<number> {
  const { data } = await downloadObject(vaultKey(companyId, artifact));
  if (sha(data) !== digest) throw new Error('Archive file does not match its record');
  const saved = JSON.parse(unseal(data).toString()) as { tenant: string; fingerprint: Record<string, [number, string]> };
  const { tables } = await readTables(companyId, namespace);
  const same = saved.tenant === companyId && Object.keys(saved.fingerprint).length === tables.size
    && [...tables].every(([name, table]) => saved.fingerprint[name]?.[0] === table.rows && saved.fingerprint[name]?.[1] === table.sha);
  if (!same) throw new Error('Company data differs from its archive');
  return tables.size;
}

async function processNext(): Promise<Record<string, unknown> | null> {
  let job: RowDataPacket | undefined;
  try {
    return await transaction(async (db) => {
      [job] = await query<RowDataPacket>("select * from recovery_jobs where state='QUEUED' order by created limit 1 for update", [], db);
      if (!job) return null;
      const companyId = String(job.companyId);
      const kind = String(job.kind);
      const [r] = await query<RowDataPacket>('select r.*, c.status from registry r join companies c on c.id=r.companyId where r.companyId=? for update', [companyId], db);
      if (!r || r.provisioning !== 'READY') throw new Error('Company is not ready');
      if (Number(r.generation) !== Number(job.generation)) throw new Error('A newer request replaced this job');
      const namespace = String(r.namespace);
      let result: { artifact: string; digest: string; tables: number };

      if (kind === 'RESTORE') {
        if (r.status !== 'ARCHIVED' || !r.requested || !/^[a-f0-9]{16}$/.test(String(r.backupId))) throw new Error('Company is not archived');
        const [original] = await query<RowDataPacket>("select digest from recovery_jobs where companyId=? and generation=? and artifact=? and kind='ARCHIVE' and state='VERIFIED'", [companyId, r.generation, r.backupId], db);
        if (!original) throw new Error('Archive record is missing');
        const artifact = String(r.backupId);
        const digest = String(original.digest);
        result = { artifact, digest, tables: await verifyArchive(companyId, namespace, artifact, digest) };
        await query("update companies set status='SUSPENDED' where id=?", [companyId], db);
        await query('update registry set requested=null,purgeAfter=null,generation=generation+1,epoch=epoch+1 where companyId=?', [companyId], db);
      } else if (kind === 'BACKUP' || kind === 'ARCHIVE') {
        if (r.status === 'ARCHIVED') throw new Error('Company is already archived');
        if (kind === 'ARCHIVE' && (!r.requested || r.status !== 'SUSPENDED' || r.held)) throw new Error('Deletion request is no longer active');
        result = await createBackup(companyId, namespace);
        await query('update registry set backupId=? where companyId=?', [result.artifact, companyId], db);
        if (kind === 'ARCHIVE') {
          await query('update registry set purgeAfter=? where companyId=?', [purgeDate(new Date()).toISOString().slice(0, 19).replace('T', ' '), companyId], db);
          await query("update companies set status='ARCHIVED' where id=?", [companyId], db);
        }
      } else throw new Error('Unsupported job');

      await query("update recovery_jobs set state='VERIFIED',artifact=?,digest=?,completed=utc_timestamp() where id=?", [result.artifact, result.digest, job.id], db);
      await query("insert into events(requestId,actor,companyId,action,reason,details,outcome) values(uuid(),'worker',?,?,?,?,'OK')",
        [companyId, kind, kind + ' verified', JSON.stringify({ jobId: job.id, artifact: result.artifact, tables: result.tables })], db);
      return { ok: true, kind, tables: result.tables };
    });
  } catch (error) {
    if (!job) throw error;
    const reason = error instanceof Error ? error.message.slice(0, 200) : 'Backup failed';
    console.error('Recovery job failed', job.kind, reason);
    await query("update recovery_jobs set state='FAILED',completed=utc_timestamp() where id=? and state='QUEUED'", [job.id]);
    await query("insert into events(requestId,actor,companyId,action,reason,details,outcome) values(uuid(),'worker',?,?,?,?,'FAILED')",
      [job.companyId, job.kind, 'Recovery job failed', JSON.stringify({ jobId: job.id, error: reason })]);
    return { ok: false, kind: job.kind };
  }
}

export async function processQueuedJobs(limit = 3): Promise<Array<Record<string, unknown>>> {
  const results: Array<Record<string, unknown>> = [];
  while (results.length < limit) {
    const result = await processNext();
    if (!result) break;
    results.push(result);
  }
  return results;
}

/** Queues a backup for each active company whose last one is older than the configured interval. */
export async function queueScheduledBackups(): Promise<void> {
  const [interval] = await query<{ value: string }>("select value from policies where name='backupInterval'");
  if (!['1', '7'].includes(String(interval?.value))) return;
  // An hour of slack keeps a daily schedule daily even when the cron starts slightly early.
  await query(
    `insert into recovery_jobs(id,companyId,generation,state,kind)
     select uuid(),r.companyId,r.generation,'QUEUED','BACKUP' from registry r join companies c on r.companyId=c.id
     where c.status='ACTIVE' and r.provisioning='READY'
       and not exists(select 1 from recovery_jobs j where j.companyId=r.companyId and (j.state='QUEUED' or (j.state='VERIFIED' and j.created>timestampadd(hour,?,utc_timestamp()))))`,
    [1 - Number(interval.value) * 24],
  );
}
