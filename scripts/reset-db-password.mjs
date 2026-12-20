// One-off: resets the Supabase postgres role password via the Management API.
// The new password is written to the gitignored .env only (never printed).
import fs from 'fs';
import crypto from 'crypto';

const ROOT = process.cwd();
const env = {};
for (const line of fs.readFileSync(`${ROOT}/.env`, 'utf-8').split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
  if (!m || line.trim().startsWith('#')) continue;
  let val = m[2].trim();
  if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
  env[m[1]] = val;
}
const token = env.SUPABASE_ACCESS_TOKEN;
const ref = new URL(env.SUPABASE_URL).hostname.split('.')[0];
if (!token) throw new Error('SUPABASE_ACCESS_TOKEN missing');

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
const password = Array.from(crypto.randomBytes(24)).map((b) => alphabet[b % alphabet.length]).join('');

const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ query: `ALTER ROLE postgres WITH PASSWORD '${password}'` }),
});
if (!res.ok) {
  console.error('Password reset failed:', res.status, (await res.text()).slice(0, 300));
  process.exit(1);
}

// Persist to the gitignored .env (both connection strings).
const lines = fs.readFileSync(`${ROOT}/.env`, 'utf-8').split(/\r?\n/);
for (let i = 0; i < lines.length; i++) {
  if (/^(DATABASE_URL|MIGRATION_DATABASE_URL)=/.test(lines[i])) {
    lines[i] = lines[i].replace(/^(postgresql:\/\/[^:]+:)[^@]*(@)/, `$1${password}$2`);
  }
}
fs.writeFileSync(`${ROOT}/.env`, lines.join('\n'));
console.log('Password reset via Management API. New value stored in .env (not shown).');
