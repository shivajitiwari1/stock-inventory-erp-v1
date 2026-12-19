import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { query as d1Run } from '@/lib/controlDb';
import { rateLimit } from '@/lib/rateLimit';
import { asString } from '@/lib/validation';

/** Public demo booking request - rate limited and honeypot-protected. */
export async function POST(request: NextRequest) {
  try {
    const limit = await rateLimit('public:demo', 10, 3600_000);
    if (!limit.ok) return NextResponse.json({ error: 'Too many requests. Try again later.' }, { status: 429 });

    const body = await request.json();
    if (body.website) return NextResponse.json({ error: 'Rejected' }, { status: 400 });

    const name = asString(body.name, 150);
    const email = asString(body.email, 255)?.toLowerCase();
    if (!name || !email) return NextResponse.json({ error: 'Name and email are required' }, { status: 400 });
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return NextResponse.json({ error: 'Invalid email' }, { status: 400 });

    await d1Run(
      'INSERT INTO demo_requests (id, name, company, email, mobile, message) VALUES (?, ?, ?, ?, ?, ?)',
      [`demo_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`, name, asString(body.company, 200),
       email, asString(body.mobile, 30), asString(body.message, 2000)]
    );
    return NextResponse.json({ received: true }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Could not submit request' }, { status: 500 });
  }
}
