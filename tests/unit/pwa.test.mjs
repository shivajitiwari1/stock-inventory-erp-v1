import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import manifest from '../../app/manifest.ts';

const proxy = readFileSync('proxy.ts', 'utf8');
function worker({ online }) {
  const handlers = {}, stored = [];
  const self = { addEventListener: (name, fn) => { handlers[name] = fn; }, skipWaiting() {}, clients: { claim() {} } };
  const caches = {
    open: async () => ({ addAll: async (items) => stored.push(...items.map((r) => r.url)), put: () => assert.fail('the worker must not store replies') }),
    match: async (key) => 'stored ' + key, keys: async () => [], delete: async () => true,
  };
  const fetch = async () => { if (!online) throw new TypeError('offline'); return 'network'; };
  vm.runInNewContext(readFileSync('public/sw.js', 'utf8'), { self, caches, fetch, URL, Response, Request: class { constructor(url) { this.url = url; } } });
  const ask = (path, mode, method = 'GET') => {
    let reply; handlers.fetch({ request: { url: 'https://erp.test' + path, mode, method }, respondWith: (r) => { reply = r; } });
    return reply;
  };
  return { handlers, stored, ask };
}

test('the app is installable and its files are reachable before sign-in', () => {
  const m = manifest();
  assert.equal(m.display, 'standalone');
  for (const size of ['192x192', '512x512']) assert.ok(m.icons.some((i) => i.sizes === size && i.purpose === 'any'));
  assert.ok(m.icons.some((i) => i.purpose === 'maskable'));
  for (const file of [...m.icons.map((i) => i.src), '/sw.js', '/offline.html']) {
    assert.ok(existsSync('public' + file), file);
    assert.ok(proxy.includes(`'${file}'`), file + ' is public');
  }
  assert.ok(proxy.includes("'/manifest.webmanifest'"));
});
test('only the offline page and icon are stored', async () => {
  const w = worker({ online: true }); let done;
  w.handlers.install({ waitUntil: (p) => { done = p; } }); await done;
  assert.deepEqual(w.stored, ['/offline.html', '/pwa-192.png']);
});
test('pages come from the network; offline shows the offline page; API calls are left alone', async () => {
  assert.equal(await worker({ online: true }).ask('/dashboard', 'navigate'), 'network');
  const off = worker({ online: false });
  assert.equal(await off.ask('/dashboard', 'navigate'), 'stored /offline.html');
  assert.equal(off.ask('/api/inventory', 'cors'), undefined);
  assert.equal(off.ask('/api/po', 'cors', 'POST'), undefined);
});
