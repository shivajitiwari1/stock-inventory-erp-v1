// One-off codemod: mysql2 type imports -> local mysql2-compatible types.
import fs from 'fs';
import path from 'path';

const ROOTS = ['app', 'lib', 'services'];
const SKIP = new Set([
  path.normalize('lib/sql/index.ts'),
  path.normalize('lib/sql/rewrite.ts'),
  path.normalize('lib/sql-types.ts'),
  path.normalize('lib/controlDb.ts'),
]);

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(p);
  }
  return out;
}

let changed = 0;
for (const file of ROOTS.flatMap((r) => walk(r))) {
  if (SKIP.has(path.normalize(file))) continue;
  const src = fs.readFileSync(file, 'utf8');
  const next = src.replace(/from\s+(['"])mysql2\/promise\1/g, "from '@/lib/sql-types'");
  if (next !== src) {
    fs.writeFileSync(file, next);
    changed++;
  }
}
console.log('files changed:', changed);
