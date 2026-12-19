// One-off codemod: await the now-async rate limiter.
import fs from 'fs';
import path from 'path';

const FILES = [
  'app/api/auth/change-password/route.ts',
  'app/api/auth/forgot-password/route.ts',
  'app/api/auth/login/route.ts',
  'app/api/auth/reset-password/route.ts',
  'app/api/company/export/route.ts',
  'app/api/platform/[...path]/route.ts',
  'app/api/public/contact/route.ts',
  'app/api/public/demo/route.ts',
  'app/api/public/register/route.ts',
  'lib/costProtection.ts',
  'lib/mfa.ts',
  'lib/platformWrite.ts',
  'proxy.ts',
];

for (const rel of FILES) {
  const file = path.resolve(rel);
  let src = fs.readFileSync(file, 'utf8');
  const before = src;
  // && rateLimit(...).ok  ->  && (await rateLimit(...)).ok
  src = src.replace(/&&\s*rateLimit\(([^;]*?)\)\.ok/g, (_, args) => `&&(await rateLimit(${args})).ok`);
  // check(rateLimit(...).ok  ->  check((await rateLimit(...)).ok
  src = src.replace(/check\(\s*rateLimit\(([^;]*?)\)\.ok/g, (_, args) => `check((await rateLimit(${args})).ok`);
  // !rateLimit(...).ok  ->  !(await rateLimit(...)).ok
  src = src.replace(/!\s*rateLimit\(([^;]*?)\)\.ok/g, (_, args) => `!(await rateLimit(${args})).ok`);
  // const x = rateLimit(...)  ->  const x = await rateLimit(...)
  src = src.replace(/(=\s*)rateLimit\(/g, '$1await rateLimit(');
  if (src !== before) {
    fs.writeFileSync(file, src);
    console.log('updated', rel);
  }
}
