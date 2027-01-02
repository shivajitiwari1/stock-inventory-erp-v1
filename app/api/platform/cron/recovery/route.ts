import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { processQueuedJobs, queueScheduledBackups } from '@/lib/recovery';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/** Vercel sends `Authorization: Bearer <CRON_SECRET>`; any other header can be forged. */
function authorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const digest = (value: string) => crypto.createHash('sha256').update(value).digest();
  return crypto.timingSafeEqual(digest(req.headers.get('authorization') ?? ''), digest(`Bearer ${secret}`));
}

export async function GET(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  await queueScheduledBackups();
  const results = await processQueuedJobs(10);
  return NextResponse.json({ ok: results.every((result) => result.ok), processed: results.length, results });
}
