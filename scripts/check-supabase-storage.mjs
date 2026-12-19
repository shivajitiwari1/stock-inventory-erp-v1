// Verify Supabase API reachability + storage bucket visibility without printing secrets.
import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';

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

const url = process.env.SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
if (!url || !secret) { console.error('SUPABASE_URL or SUPABASE_SECRET_KEY missing'); process.exit(1); }

const admin = createClient(url, secret, { auth: { persistSession: false } });
const { data: buckets, error } = await admin.storage.listBuckets();
if (error) {
  console.error('Storage API error:', error.name, '-', error.message);
  process.exit(1);
}
console.log('Storage API OK. Buckets:');
for (const b of buckets) console.log(` - ${b.name} (public: ${b.public})`);

const wanted = process.env.SUPABASE_DOCUMENTS_BUCKET;
const bucket = buckets.find((b) => b.name === wanted);
if (!bucket) console.log(`WARNING: bucket "${wanted}" not found`);
else console.log(`Bucket "${wanted}" exists. public=${bucket.public} (expected false)`);
