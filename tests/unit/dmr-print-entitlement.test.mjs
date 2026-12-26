import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const read = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
function loadTypeScript(path, globals = {}) {
  const exports = {};
  const compiled = ts.transpileModule(read(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText;
  runInNewContext(compiled, { exports, ...globals });
  return exports;
}

test('DMR import requires parent AND exact submodule entitlement', () => {
  const { isDmrExcelImportEnabled: allowed } = loadTypeScript('lib/dmrImportAccess.ts');
  for (const modules of [[], ['dmr'], ['dmr:/dmr/import'], ['dmr','dmr:/dmr']]) assert.equal(allowed(modules), false);
  assert.equal(allowed(['dmr','dmr:/dmr/import']), true);
});

test('print only on deliberate calls; successive prints use fresh content and frames are cleaned', () => {
  const frames = [], printed = [];
  const document = {
    createElement: () => {
      let html = '', afterprint;
      const frame = {
        style: {}, setAttribute() {}, remove() { this.removed = true; },
        contentDocument: { open() {}, write(value) { html = value; }, close() {} },
        contentWindow: {
          addEventListener(name, cb) { assert.equal(name, 'afterprint'); afterprint = cb; },
          removeEventListener() { afterprint = undefined; },
          focus() {},
          print() { printed.push(html); afterprint?.(); }
        }
      };
      return frame;
    },
    body: { appendChild(frame) { frames.push(frame); } }
  };
  const { printHtmlDocument } = loadTypeScript('lib/printDocument.ts', { document, setTimeout, clearTimeout });
  assert.equal(frames.length, 0);
  printHtmlDocument('<html>DMR-00130</html>');
  printHtmlDocument('<html>DMR-00129</html>');
  assert.deepEqual(printed, ['<html>DMR-00130</html>', '<html>DMR-00129</html>']);
  assert.equal(frames.length, 2);
  assert.ok(frames.every(f => f.removed));
});

test('DMR print handler actually invokes print and both layers use the same entitlement', () => {
  const page = read('app/dmr/page.tsx'), api = read('app/api/dmr/import/route.ts');
  assert.match(page, /onClick=\{printDetail\}/);
  assert.match(page, /printHtmlDocument\(/);
  assert.doesNotMatch(page, /setPrintContent|setPrintTitle|<PrintWrapper/);
  assert.match(page, /isDmrExcelImportEnabled\(modules\).*canDo\('dmr', 'import'\)/);
  assert.match(api, /isDmrExcelImportEnabled\(ctx\.modules\)/);
  assert.match(api, /requirePermission\(user, 'dmr', 'import'\)/);
  assert.ok(api.indexOf('if (!isDmrExcelImportEnabled(ctx.modules))') < api.indexOf('const formData = await request.formData()'));
});
