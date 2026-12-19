/**
 * Cost protection & anti-abuse checks against the running app.
 * Run (app must be running on :3000): node tests/security/cost-protection.mjs
 *
 * Ordering matters: the deliberate rate-limit burst runs LAST because all
 * localhost traffic shares one IP bucket (forwarded headers are not trusted).
 */
import bcrypt from 'bcryptjs';
import { connect } from '../helpers/db.mjs';

const base = 'http://127.0.0.1:3000';
const conn = await connect();

let passed = 0;
let failed = 0;
const check = (name, cond, detail) => {
  if (cond) { passed++; console.log(`PASS ${name}`); }
  else { failed++; console.log(`FAIL ${name}`, detail ?? ''); }
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const stamp = Date.now();
const userA = { id: `usr_qa_cost_a_${stamp}`, email: `qa-cost-a-${stamp}@localhost`, pw: crypto.randomUUID() };
const userB = { id: `usr_qa_cost_b_${stamp}`, email: `qa-cost-b-${stamp}@localhost`, pw: crypto.randomUUID() };

async function mkUser(u) {
  await conn.query(
    `INSERT INTO users (id, name, email, password, role, status, permissions, mustChangePassword, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, 'ADMIN', 'ACTIVE', '{}', 0, NOW(), NOW())`,
    [u.id, `QA ${u.id}`, u.email, await bcrypt.hash(u.pw, 10)]
  );
  await conn.query(
    `INSERT INTO company_memberships (id, companyId, userId, role, permissions, status)
     VALUES (?, 'company_medhavya', ?, 'ADMIN', '{}', 'ACTIVE')`,
    [`mem_${u.id}`, u.id]
  );
}

async function login(u) {
  const res = await fetch(base + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: base },
    body: JSON.stringify({ email: u.email, password: u.pw }),
  });
  return (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
}

try {
  await mkUser(userA);
  await mkUser(userB);
  const cookiesA = await login(userA);
  const cookiesB = await login(userB);

  const get = (cookies, url) => fetch(base + url, { headers: { cookie: cookies } });

  // If a previous run left the shared buckets hot, wait for the window to roll over.
  if ((await get(cookiesB, '/api/rfqs?pageSize=1')).status === 429) {
    console.log('… shared rate-limit window is hot from a previous run, waiting 61s');
    await sleep(61_000);
  }

  // ── Private caching ──
  const probe = await get(cookiesB, '/api/rfqs?pageSize=1');
  const cacheControl = probe.headers.get('cache-control');
  check('API responses are private, no-store', (cacheControl ?? '').includes('no-store') && (cacheControl ?? '').includes('private'), cacheControl);

  // ── Pagination cap ──
  const capped = await (await get(cookiesB, '/api/rfqs?pageSize=10000')).json();
  check('pageSize is capped at 100', capped.pageSize === 100, capped.pageSize);

  // ── Emergency restriction of expensive operations ──
  const setMode = (mode) => fetch(base + '/api/admin/cost-settings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', cookie: cookiesB, Origin: base },
    body: JSON.stringify({ emergencyMode: mode }),
  });
  const set = await setMode('restrict');
  check('Emergency mode can be enabled by admin', set.status === 200, set.status);
  const restricted = await get(cookiesB, '/api/reports?type=stock');
  check('Reports restricted during emergency (503)', restricted.status === 503, restricted.status);

  await setMode('off');
  const metricsAfter = await (await get(cookiesB, '/api/admin/metrics')).json();
  const level = metricsAfter?.degradation?.level ?? 0;
  const normal = await get(cookiesB, '/api/reports?type=stock');
  if (level < 2) {
    check('Reports work again after emergency cleared (200)', normal.status === 200, normal.status);
  } else {
    // Real memory pressure keeps expensive ops restricted - that is the intended policy.
    check(`Reports stay restricted under real pressure (level ${level}: ${metricsAfter?.degradation?.reason})`, normal.status === 503, normal.status);
  }

  // ── Quota validation ──
  const badQuota = await fetch(base + '/api/admin/cost-settings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', cookie: cookiesB, Origin: base },
    body: JSON.stringify({ userPerMinute: 1 }),
  });
  check('Out-of-range quota rejected (400)', badQuota.status === 400, badQuota.status);

  // ── Metrics ──
  const metricsRes = await get(cookiesB, '/api/admin/metrics');
  const metrics = await metricsRes.json();
  check('Metrics endpoint returns local data for admin', metricsRes.status === 200 && metrics.source === 'LOCAL_METRICS', metricsRes.status);
  check('Provider billing is explicitly not connected', metrics.providerBillingConnected === false);

  // ── Deliberate burst LAST: per-user rate limit ──
  let saw429 = false;
  let retryAfter = null;
  for (let i = 0; i < 280; i++) {
    const res = await get(cookiesA, '/api/rfqs?pageSize=1');
    if (res.status === 429) {
      saw429 = true;
      retryAfter = res.headers.get('retry-after');
      break;
    }
  }
  check('Excessive requests receive HTTP 429', saw429);
  check('429 includes Retry-After header', retryAfter !== null && Number(retryAfter) > 0, retryAfter);
} finally {
  await conn.query("UPDATE app_settings SET settingValue = 'off' WHERE settingKey = 'cost.emergencyMode'");
  await conn.query('DELETE FROM company_memberships WHERE userId IN (?, ?)', [userA.id, userB.id]);
  await conn.query('DELETE FROM users WHERE id IN (?, ?)', [userA.id, userB.id]);
  await conn.end();
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
