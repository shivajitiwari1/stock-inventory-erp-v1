/**
 * Shared rate limiter backed by the platform database.
 * Serverless deployments run many isolated instances, so limits must live in
 * shared storage rather than process memory.
 */
import { query } from './controlDb';

export type RateLimitResult = { ok: boolean; retryAfterSeconds: number };

export async function rateLimit(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
  const bucket = `${key}:${limit}:${windowMs}`;
  const resetAt = new Date(Date.now() + windowMs).toISOString().slice(0, 19).replace('T', ' ');
  try {
    const [row] = await query<{ count: number; resetAt: string }>(
      `INSERT INTO rate_limits(bucket, count, "resetAt") VALUES (?, 1, ?)
       ON CONFLICT ("bucket") DO UPDATE SET
         count = CASE WHEN rate_limits."resetAt" <= utc_timestamp() THEN 1 ELSE rate_limits.count + 1 END,
         "resetAt" = CASE WHEN rate_limits."resetAt" <= utc_timestamp() THEN EXCLUDED."resetAt" ELSE rate_limits."resetAt" END
       RETURNING count, "resetAt"`,
      [bucket, resetAt]
    );
    if (row && Number(row.count) > limit) {
      const retryAfterSeconds = Math.max(1, Math.ceil((new Date(row.resetAt.replace(' ', 'T') + 'Z').getTime() - Date.now()) / 1000));
      return { ok: false, retryAfterSeconds };
    }
    return { ok: true, retryAfterSeconds: 0 };
  } catch (e) {
    // The database is required for the request anyway; do not lock users out
    // because the limiter itself failed.
    console.error('Rate limit unavailable', (e as { code?: string })?.code ?? 'unexpected');
    return { ok: true, retryAfterSeconds: 0 };
  }
}

export async function resetRateLimit(key: string): Promise<void> {
  await query('DELETE FROM rate_limits WHERE bucket LIKE ?', [key + ':%']);
}
