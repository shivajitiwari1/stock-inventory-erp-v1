/**
 * Public pages test: every header/footer linked page uses the dark design,
 * renders an h1, keeps navigation/footer consistent and has no mobile overflow.
 * Run (app must be running on :3000): node tests/web/pages.spec.mjs
 */
import { chromium } from 'playwright';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:3000';
let passed = 0;
let failed = 0;
const check = (name, cond, detail) => {
  if (cond) { passed++; console.log(`PASS ${name}`); }
  else { failed++; console.log(`FAIL ${name}`, detail ?? ''); }
};

const DARK_ROUTES = [
  '/features', '/industries', '/pricing', '/support', '/demo', '/about', '/contact',
  '/legal/privacy', '/legal/terms', '/legal/subscription', '/legal/refund', '/legal/cookie', '/legal/retention',
];
const AUTH_ROUTES = ['/login', '/register'];
const ALL_LINKS = [...DARK_ROUTES, ...AUTH_ROUTES];

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  page.on('console', (msg) => {
    // Ignore expected network responses (e.g. 401 from /api/support/tickets when signed out).
    if (msg.type() === 'error' && !msg.text().startsWith('Failed to load resource')) pageErrors.push(msg.text());
  });

  // 1. Response status for every linked route
  for (const route of ALL_LINKS) {
    const res = await page.request.get(base + route);
    check(`GET ${route} -> 200`, res.status() === 200, res.status());
  }

  // 2. Dark design checks for every marketing route
  for (const route of DARK_ROUTES) {
    await page.goto(base + route, { waitUntil: 'networkidle' });
    const info = await page.evaluate(() => {
      const h1 = document.querySelector('h1');
      const shell = document.querySelector('div.bg-\\[\\#070B18\\]');
      const header = document.querySelector('header');
      const footer = document.querySelector('footer');
      const login = header?.querySelector('a[href="/login"]');
      const register = header?.querySelector('a[href="/register"]');
      const privacy = footer?.querySelector('a[href="/legal/privacy"]');
      return {
        h1: h1?.textContent?.trim() ?? '',
        bg: shell ? getComputedStyle(shell).backgroundColor : '',
        headerH: header ? Math.round(header.getBoundingClientRect().height) : 0,
        hasLogin: !!login,
        hasRegister: !!register,
        hasPrivacy: !!privacy,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    check(`${route}: h1 rendered`, info.h1.length > 0, info.h1);
    check(`${route}: dark navy shell`, info.bg === 'rgb(7, 11, 24)', info.bg);
    check(`${route}: dark nav with auth links`, info.headerH > 0 && info.hasLogin && info.hasRegister, info);
    check(`${route}: dark footer present`, info.hasPrivacy, info);
    check(`${route}: no desktop overflow`, info.overflow <= 1, info.overflow);
  }

  // 3. Auth pages still respond and keep dark gradient look
  for (const route of AUTH_ROUTES) {
    await page.goto(base + route, { waitUntil: 'networkidle' });
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const gradientHost = await page.evaluate(() =>
      Array.from(document.querySelectorAll('div')).some((d) => {
        const s = getComputedStyle(d);
        return s.backgroundImage.includes('gradient') && d.getBoundingClientRect().height >= window.innerHeight - 2;
      }),
    );
    check(`${route}: renders dark gradient auth page`, gradientHost, bg);
  }

  // 4. Mobile: no horizontal overflow on every marketing route
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
  for (const route of DARK_ROUTES) {
    await mobile.goto(base + route, { waitUntil: 'networkidle' });
    const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(`Mobile ${route}: no horizontal overflow`, overflow <= 1, overflow);
  }
  await mobile.close();

  // 5. No runtime errors while checking public pages
  check('No browser runtime errors on public pages', pageErrors.length === 0, pageErrors.slice(0, 5));

  await page.close();
} finally {
  await browser.close();
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
