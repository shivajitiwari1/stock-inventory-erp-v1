/**
 * Bounded in-memory rate limiter for sensitive endpoints (login, etc.).
 * Single-process scope is acceptable for the localhost deployment; a shared
 * store would be required for multi-instance deployments.
 */

const buckets = new Map<string, { count: number; resetAt: number }>();
const MAX_ENTRIES = 5000;

export function rateLimit(
  key: string,
  limit: number,
  windowMs: number
): { ok: boolean; retryAfterSeconds: number } {
  const now = Date.now();

  if (buckets.size > MAX_ENTRIES) {
    for (const [k, v] of buckets) {
      if (v.resetAt <= now) buckets.delete(k);
    }
  }

  if (buckets.size >= MAX_ENTRIES && !buckets.has(key)) return { ok:false, retryAfterSeconds:60 };
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, retryAfterSeconds: 0 };
  }

  bucket.count += 1;
  if (bucket.count > limit) {
    return { ok: false, retryAfterSeconds: Math.ceil((bucket.resetAt - now) / 1000) };
  }
  return { ok: true, retryAfterSeconds: 0 };
}

export function resetRateLimit(key: string): void {
  buckets.delete(key);
}
