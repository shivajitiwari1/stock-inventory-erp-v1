import { NextResponse } from 'next/server';

/**
 * Legacy web-exposed migration endpoint - removed from web access by design.
 * Schema changes now run through the local CLI: `npm run db:migrate`.
 */
export async function POST() {
  return NextResponse.json(
    { error: 'Not found. Database migrations are CLI-only: npm run db:migrate' },
    { status: 404 }
  );
}

export async function GET() {
  return NextResponse.json({ error: 'Not found' }, { status: 404 });
}
