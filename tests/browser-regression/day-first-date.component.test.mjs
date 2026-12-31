// Supplementary component regression only: this never connects to the ERP or its database.
// Run: node --test tests/browser-regression/day-first-date.component.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { chromium } from '@playwright/test';

const root = fileURLToPath(new URL('../..', import.meta.url));
const require = createRequire(import.meta.url);

test('day-first date component preserves ISO values and blocks incomplete/invalid manual and native form submissions', async (t) => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'erp-date-regression-'));
  t.after(() => fs.rm(tmp, { recursive: true, force: true }));
  const loader = path.join(tmp, 'ts-loader.cjs');
  const fixture = path.join(tmp, 'fixture.tsx');
  await fs.writeFile(loader, `const ts=require(${JSON.stringify(require.resolve('typescript'))});module.exports=function(s){return ts.transpileModule(s,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.ESNext},fileName:this.resourcePath}).outputText;};`);
  await fs.writeFile(fixture, `
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import DateInput, { reportDateInputs } from "@/components/ui/DateInput";
function Fixture() {
  const [value, setValue] = useState("2026-12-30");
  const [due, setDue] = useState("");
  const [count, setCount] = useState(0);
  const [saved, setSaved] = useState("");
  const scope = useRef(null);
  const record = () => { setCount(c => c+1); setSaved(value + "|" + due); };
  return <form ref={scope} onSubmit={e=>{e.preventDefault();record()}}>
    <label htmlFor="invoice">Invoice date</label><DateInput id="invoice" required name="invoice" value={value} onValueChange={setValue} aria-label="Invoice date"/>
    <label htmlFor="due">Due date</label><DateInput id="due" name="due" value={due} min={value || undefined} onValueChange={setDue} aria-label="Due date"/>
    <button type="button" onClick={()=>{if(reportDateInputs(scope.current))record()}}>Manual save</button>
    <button type="submit">Native save</button>
    <button type="button" onClick={()=>{setValue("2026-05-20");setDue("")}}>Reset dates</button>
    <button type="button" onClick={()=>setValue("2026-04-03")}>Restore prior date</button>
    <button type="button" onClick={()=>setValue("03/04/2026")}>Malformed stored date</button>
    <output id="iso">{value}</output><output id="due-iso">{due}</output>
    <output id="saved">{saved}</output><output id="count">{count}</output>
  </form>;
}
createRoot(document.getElementById("root")).render(<Fixture/>);
`);
  const webpack = require('next/dist/compiled/webpack/webpack').webpack;
  await new Promise((resolve, reject) => webpack({
    mode: 'development', devtool: false, context: root,
    entry: fixture, output: { path: tmp, filename: 'fixture.js' },
    resolve: { extensions: ['.tsx','.ts','.js'], alias: {'@': root}, modules: [path.join(root, 'node_modules')] },
    module: { rules: [{ test: /\.tsx?$/, use: loader }] },
  }, (error, stats) => {
    if (error || stats?.hasErrors()) reject(error || new Error(stats.toString({errors:true,warnings:false})));
    else resolve();
  }));
  // Prefer Playwright's installed bundled Chromium when present, otherwise system Chromium.
  let executablePath;
  try { await fs.access(chromium.executablePath()); executablePath = chromium.executablePath(); }
  catch { executablePath = process.env.CHROMIUM_EXECUTABLE_PATH || '/usr/bin/chromium'; }
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
  t.after(() => browser.close());
  const page = await browser.newPage({ locale: 'en-US' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setContent('<html lang="en"><body><div id="root"></div></body></html>');
  await page.addScriptTag({ path: path.join(tmp, 'fixture.js') });
  const invoice = page.getByRole('textbox', { name: 'Invoice date' });
  const due = page.getByRole('textbox', { name: 'Due date' });
  const count = page.locator('#count');
  await invoice.waitFor();
  assert.equal(await invoice.inputValue(), '30/12/2026');
  assert.equal(await due.getAttribute('placeholder'), 'DD/MM/YYYY');
  await invoice.fill('03/04/2026');
  assert.equal(await page.locator('#iso').textContent(), '2026-04-03');
  await due.fill('31/02/2026');
  assert.equal(await page.locator('#due-iso').textContent(), '');
  assert.equal(await due.getAttribute('aria-invalid'), 'true');
  await page.getByRole('button', {name:'Manual save'}).click();
  assert.equal(await count.textContent(), '0');
  await page.getByRole('button', {name:'Native save'}).click();
  assert.equal(await count.textContent(), '0');
  await due.fill('02/04/2026');
  assert.match(await page.getByRole('alert').textContent(), /on or after 03\/04\/2026/);
  await page.getByRole('button', {name:'Manual save'}).click();
  assert.equal(await count.textContent(), '0');
  await due.fill('05042026');
  assert.equal(await due.inputValue(), '05/04/2026');
  assert.equal(await page.locator('#due-iso').textContent(), '2026-04-05');
  await page.getByRole('button', {name:'Manual save'}).click();
  assert.equal(await count.textContent(), '1');
  assert.equal(await page.locator('#saved').textContent(), '2026-04-03|2026-04-05');
  const values = await page.locator('form').evaluate(form => Object.fromEntries(new FormData(form)));
  assert.deepEqual(values, {invoice:'2026-04-03', due:'2026-04-05'});
  await invoice.fill('03/04');
  assert.equal(await page.locator('#iso').textContent(), '2026-04-03');
  await page.getByRole('button', {name:'Manual save'}).click();
  assert.equal(await count.textContent(), '1');
  await page.getByRole('button', {name:'Reset dates'}).click();
  await page.getByRole('button', {name:'Restore prior date'}).click();
  assert.equal(await invoice.inputValue(), '03/04/2026');
  await page.getByRole('button', {name:'Malformed stored date'}).click();
  await page.getByRole('button', {name:'Manual save'}).click();
  assert.equal(await count.textContent(), '1');
  await invoice.fill('');
  await page.getByRole('button', {name:'Native save'}).click();
  assert.equal(await count.textContent(), '1');
  await page.getByRole('button', {name:'Reset dates'}).click();
  assert.equal(await invoice.inputValue(), '20/05/2026');
  assert.equal(await due.inputValue(), '');
  // Programmatic native calendar value selection exercises the calendar callback;
  // the OS picker itself is not automated by Playwright.
  await page.locator('input[type=date]').first().fill('2026-05-22');
  assert.equal(await invoice.inputValue(), '22/05/2026');
  assert.equal(await page.locator('#iso').textContent(), '2026-05-22');
  await page.getByRole('button', {name:'Native save'}).click();
  assert.equal(await count.textContent(), '2');
  assert.deepEqual(errors, []);
});
