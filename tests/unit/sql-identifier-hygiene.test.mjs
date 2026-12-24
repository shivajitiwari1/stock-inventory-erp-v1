// Run: node --test tests/unit/sql-identifier-hygiene.test.mjs
// The Postgres compatibility rewriter (lib/sql/rewrite.ts) turns every
// double-quoted token into a single-quoted string literal, which silently
// breaks SQL that uses "camelCase" identifiers. Bare camelCase is required.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const roots = ['app', 'lib', 'services', 'scripts'];
const sqlRe = /\b(SELECT|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|ALTER\s+TABLE|CREATE\s+(TABLE|INDEX)|JOIN|WHERE)\b/i;
const camel = /"[a-z]+[A-Z][A-Za-z0-9]*"/g;
const findings = [];

function checkLiteral(file, raw, startOffset, source) {
  if (!sqlRe.test(raw)) return;
  let m;
  camel.lastIndex = 0;
  while ((m = camel.exec(raw))) {
    const line = source.slice(0, startOffset + m.index).split(/\r?\n/).length;
    findings.push(`${file}:${line}: ${m[0]}`);
  }
}

function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name).replaceAll('\\', '/');
    if (e.isDirectory()) {
      if (!['node_modules', '.next', '.git'].includes(e.name)) walk(p);
    } else if (/\.(ts|tsx)$/.test(e.name) && !e.name.endsWith('.d.ts')) {
      const s = fs.readFileSync(p, 'utf8');
      // Template literals (handle escapes, stop at unescaped backtick).
      let i = 0;
      while (i < s.length) {
        const ch = s[i];
        if (ch === '`') {
          let j = i + 1;
          while (j < s.length && s[j] !== '`') { if (s[j] === '\\') j++; j++; }
          checkLiteral(p, s.slice(i + 1, j), i + 1, s);
          i = j + 1;
        } else if (ch === "'" || ch === '"') {
          // Only single-line string literals are considered (queries may be single-quoted).
          let j = i + 1;
          while (j < s.length && s[j] !== ch && s[j] !== '\n') { if (s[j] === '\\') j++; j++; }
          if (s[j] === ch) checkLiteral(p, s.slice(i + 1, j), i + 1, s);
          i = j + 1;
        } else i++;
      }
    }
  }
}

for (const r of roots) if (fs.existsSync(r)) walk(r);

test('no double-quoted camelCase identifiers inside SQL literals', () => {
  assert.deepEqual(findings, []);
});
