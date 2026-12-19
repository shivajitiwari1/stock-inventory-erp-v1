// Diagnose the configured Supabase connection strings without printing secrets.
import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();
for (const file of ['.env.local', '.env']) {
  const p = path.join(ROOT, file);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, 'utf-8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    let val = m[2].trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    if (process.env[m[1]] === undefined) process.env[m[1]] = val;
  }
}

for (const name of ['DATABASE_URL', 'MIGRATION_DATABASE_URL']) {
  const raw = process.env[name];
  if (!raw) { console.log(name, ': missing'); continue; }
  let u;
  try { u = new URL(raw); } catch { console.log(name, ': unparseable URL'); continue; }
  const pw = decodeURIComponent(u.password);
  const known = {
    empty: pw === '',
    literal_password: /^password$/i.test(pw),
    equals_secret_key: pw === process.env.SUPABASE_SECRET_KEY,
    equals_publishable_key: pw === process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    has_brackets: /[\[\]{}<>]/.test(pw),
    looks_placeholder: /your|placeholder|xxx|changeme|\[/i.test(pw),
  };
  console.log(`\n${name}:`);
  console.log('  scheme:', u.protocol, ' host:', u.hostname, ' port:', u.port || '(default)');
  console.log('  user:', u.username);
  console.log('  database:', u.pathname.slice(1) || '(none)');
  console.log('  params:', [...u.searchParams.keys()].join(', ') || '(none)');
  console.log('  password length:', pw.length, ' charset:', [/[A-Z]/.test(pw) && 'A-Z', /[a-z]/.test(pw) && 'a-z', /[0-9]/.test(pw) && '0-9', /[^A-Za-z0-9]/.test(pw) && 'special'].filter(Boolean).join(' '));
  console.log('  flags:', Object.entries(known).filter(([, v]) => v).map(([k]) => k).join(', ') || '(none)');
}
console.log('\nSUPABASE_URL host:', process.env.SUPABASE_URL ? new URL(process.env.SUPABASE_URL).hostname : 'missing');
console.log('SUPABASE_DOCUMENTS_BUCKET:', process.env.SUPABASE_DOCUMENTS_BUCKET ? '(set)' : 'missing');
