import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { query as d1Run } from '@/lib/controlDb';
import { rateLimit } from '@/lib/rateLimit';
import { asString } from '@/lib/validation';

/** Public contact form - rate limited, honeypot-protected, stored locally. */
export async function POST(request: NextRequest) {
  try {
    const limit = await rateLimit('public:contact', 10, 3600_000);
    if (!limit.ok) return NextResponse.json({ error: 'Too many messages. Try again later.' }, { status: 429 });

    const body = await request.json();
    if (body.website) return NextResponse.json({ error: 'Rejected' }, { status: 400 });

    const name = asString(body.name, 150);
    const email = asString(body.email, 255)?.toLowerCase();
    const subject = asString(body.subject, 200);
    const message = asString(body.message, 4000);
    if (!name || !email || !message) return NextResponse.json({ error: 'Name, email and message are required' }, { status: 400 });
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return NextResponse.json({ error: 'Invalid email' }, { status: 400 });

    await d1Run(
      'INSERT INTO contact_messages (id, name, email, subject, message) VALUES (?, ?, ?, ?, ?)',
      [`msg_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`, name, email, subject, message]
    );
    return NextResponse.json({ received: true }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Could not send message' }, { status: 500 });
  }
}
