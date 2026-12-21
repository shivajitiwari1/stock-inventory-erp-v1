import os from 'os';
import { d1Query } from './d1';
import { rateLimitMany } from './rateLimit';
import { context } from './controlDb';

/**
 * Application-level cost protection with shared database-backed rate limits.
 *
 * - Fixed-window rate limits (global / per user / per company / per IP)
 *   reuse the shared database limiter in lib/rateLimit.ts.
 * - In-memory counters feed the Super Admin dashboard; they reset on restart
 *   and are clearly labelled as local metrics (never provider billing data).
 * - Bounded semaphores cap expensive work (reports, OCR, backups) with a
 *   queue limit so memory cannot grow without bound.
 * - Degradation levels come from configurable thresholds in app_settings.
 */

export interface CostSettings {
  budgetMonthly: number;
  warnPercent: number;
  restrictPercent: number;
  pausePercent: number;
  globalPerMinute: number;
  userPerMinute: number;
  companyPerMinute: number;
  ipPerMinute: number;
  emergencyMode: 'off' | 'restrict' | 'pause' | 'maintenance';
  reportConcurrency: number;
  ocrConcurrency: number;
  backupConcurrency: number;
}

const DEFAULTS: CostSettings = {
  budgetMonthly: 0,
  warnPercent: 85,      // Higher thresholds for development
  restrictPercent: 90,  // Higher thresholds for development
  pausePercent: 95,     // Higher thresholds for development
  globalPerMinute: 600,
  userPerMinute: 240,
  companyPerMinute: 360,
  ipPerMinute: 300,
  emergencyMode: 'off',
  reportConcurrency: 4,  // Higher concurrency for development
  ocrConcurrency: 2,
  backupConcurrency: 2,
};

const SETTING_KEYS: Record<keyof CostSettings, string> = {
  budgetMonthly: 'cost.budgetMonthly',
  warnPercent: 'cost.warnPercent',
  restrictPercent: 'cost.restrictPercent',
  pausePercent: 'cost.pausePercent',
  globalPerMinute: 'cost.globalPerMinute',
  userPerMinute: 'cost.userPerMinute',
  companyPerMinute: 'cost.companyPerMinute',
  ipPerMinute: 'cost.ipPerMinute',
  emergencyMode: 'cost.emergencyMode',
  reportConcurrency: 'cost.reportConcurrency',
  ocrConcurrency: 'cost.ocrConcurrency',
  backupConcurrency: 'cost.backupConcurrency',
};

const cached = new Map<string, { value: CostSettings; at: number }>();
const MAX_CACHED_TENANTS = 50;
const CACHE_MS = 30_000;

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

const isDev = process.env.NODE_ENV === 'development';

/** Settings from app_settings with a short cache; safe defaults on any failure. */
export async function getCostSettings(fresh = false): Promise<CostSettings> {
  // app_settings is tenant-scoped; never share one company's settings with another.
  let namespace: string | undefined;
  try { namespace = context().namespace; } catch { /* no tenant context: do not cache */ }
  const entry = namespace ? cached.get(namespace) : undefined;
  if (!fresh && entry && Date.now() - entry.at < CACHE_MS) return entry.value;
  const value: CostSettings = { ...DEFAULTS };
  try {
    const rows = await d1Query<{ settingKey: string; settingValue: string | null }>(
      'SELECT settingKey, settingValue FROM app_settings WHERE settingKey LIKE ?',
      ['cost.%']
    );
    const map = Object.fromEntries(rows.map((r) => [r.settingKey, r.settingValue]));
    const read = (key: keyof CostSettings) => map[SETTING_KEYS[key]];
    value.budgetMonthly = Number(read('budgetMonthly')) || 0;
    value.warnPercent = clampInt(read('warnPercent'), DEFAULTS.warnPercent, 10, 99);
    value.restrictPercent = clampInt(read('restrictPercent'), DEFAULTS.restrictPercent, 20, 100);
    value.pausePercent = clampInt(read('pausePercent'), DEFAULTS.pausePercent, 30, 100);
    value.globalPerMinute = clampInt(read('globalPerMinute'), DEFAULTS.globalPerMinute, 30, 100000);
    value.userPerMinute = clampInt(read('userPerMinute'), DEFAULTS.userPerMinute, 10, 10000);
    value.companyPerMinute = clampInt(read('companyPerMinute'), DEFAULTS.companyPerMinute, 10, 20000);
    value.ipPerMinute = clampInt(read('ipPerMinute'), DEFAULTS.ipPerMinute, 10, 10000);
    const mode = String(read('emergencyMode') ?? 'off');
    value.emergencyMode = (['off', 'restrict', 'pause', 'maintenance'].includes(mode) ? mode : 'off') as CostSettings['emergencyMode'];
    value.reportConcurrency = clampInt(read('reportConcurrency'), DEFAULTS.reportConcurrency, 1, 8);
    value.ocrConcurrency = clampInt(read('ocrConcurrency'), DEFAULTS.ocrConcurrency, 1, 4);
    value.backupConcurrency = clampInt(read('backupConcurrency'), DEFAULTS.backupConcurrency, 1, 3);
  } catch {
    /* fall back to defaults when the DB is unavailable */
  }
  
  // Development override: disable cost protection for local development
  if (isDev) {
    value.warnPercent = 95;
    value.restrictPercent = 98;
    value.pausePercent = 99;
    value.emergencyMode = 'off';
    value.reportConcurrency = 8;
  }
  
  if (namespace) {
    if (!cached.has(namespace) && cached.size >= MAX_CACHED_TENANTS) {
      const oldest = cached.keys().next().value;
      if (oldest !== undefined) cached.delete(oldest);
    }
    cached.set(namespace, { value, at: Date.now() });
  }
  return value;
}

export function invalidateCostSettingsCache(): void {
  cached.clear();
}

// ── Metrics (local, in-memory; reset on restart) ─────────────────────────────

export interface CostMetrics {
  startedAt: number;
  apiRequests: number;
  blocked429: number;
  blockedExpensive: number;
  byCompany: Record<string, number>;
}

const metrics: CostMetrics = { startedAt: Date.now(), apiRequests: 0, blocked429: 0, blockedExpensive: 0, byCompany: {} };

export function recordApiRequest(companyId?: string): void {
  metrics.apiRequests += 1;
  if (companyId) metrics.byCompany[companyId] = (metrics.byCompany[companyId] ?? 0) + 1;
}

export function recordBlocked(status: 'rate' | 'expensive'): void {
  if (status === 'rate') metrics.blocked429 += 1;
  else metrics.blockedExpensive += 1;
}

export function getMetrics(): CostMetrics {
  return { ...metrics, byCompany: { ...metrics.byCompany } };
}

// ── Request admission ────────────────────────────────────────────────────────

export interface AdmissionResult {
  allowed: boolean;
  retryAfterSeconds: number;
  scope?: 'global' | 'company' | 'user' | 'ip';
}

/**
 * Apply global / company / user / IP limits for one API request.
 * Client IPs are only trusted behind a configured trusted proxy; otherwise the
 * socket peer is unknown to the app and a constant key is used.
 */
export async function admitApiRequest(opts: {
  userId?: string;
  companyId?: string;
  clientIp: string;
}): Promise<AdmissionResult> {
  const s = await getCostSettings();
  const checks: Array<{ scope: AdmissionResult['scope']; key: string; limit: number }> = [
    { scope: 'global', key: 'cost:global', limit: s.globalPerMinute },
  ];
  if (opts.companyId) checks.push({ scope: 'company', key: `cost:company:${opts.companyId}`, limit: s.companyPerMinute });
  if (opts.userId) checks.push({ scope: 'user', key: `cost:user:${opts.userId}`, limit: s.userPerMinute });
  checks.push({ scope: 'ip', key: `cost:ip:${opts.clientIp}`, limit: s.ipPerMinute });

  // One atomic multi-row upsert, with the same global -> company -> user -> IP
  // priority when reporting the first refusal; no change to configured limits.
  const results = await rateLimitMany(checks, 60_000);
  for (let i = 0; i < checks.length; i++) {
    if (!results[i].ok) {
      recordBlocked('rate');
      return { allowed: false, retryAfterSeconds: results[i].retryAfterSeconds, scope: checks[i].scope };
    }
  }
  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Resolve the client IP. Forwarded headers are spoofable, so they are only
 * honoured when TRUSTED_PROXY=true (deployment behind nginx/Cloudflare).
 */
export function clientIpFrom(headers: Headers): string {
  if (process.env.TRUSTED_PROXY === 'true') {
    const cf = headers.get('cf-connecting-ip');
    if (cf) return cf.slice(0, 64);
    const xff = headers.get('x-forwarded-for');
    if (xff) return xff.split(',')[0].trim().slice(0, 64);
    const real = headers.get('x-real-ip');
    if (real) return real.slice(0, 64);
  }
  return 'direct';
}

// ── Bounded semaphores for expensive work ────────────────────────────────────

class BoundedSemaphore {
  private active = 0;
  constructor(readonly name: string) {}

  stats(max: number) {
    return { name: this.name, active: this.active, max, queued: 0 };
  }

  /** Returns a release function, or null when the concurrency cap is reached. */
  tryAcquire(max: number): (() => void) | null {
    if (this.active >= max) return null;
    this.active += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.active = Math.max(0, this.active - 1);
    };
  }
}

const semaphores = {
  report: new BoundedSemaphore('report'),
  ocr: new BoundedSemaphore('ocr'),
  backup: new BoundedSemaphore('backup'),
};

export type ExpensiveJob = keyof typeof semaphores;

/** Acquire a slot for expensive work; null means "try again later" (429/503). */
export async function acquireExpensive(job: ExpensiveJob): Promise<(() => void) | null> {
  const s = await getCostSettings();
  const max = job === 'report' ? s.reportConcurrency : job === 'ocr' ? s.ocrConcurrency : s.backupConcurrency;
  return semaphores[job].tryAcquire(max);
}

export function expensiveStats(settings: CostSettings) {
  return [
    semaphores.report.stats(settings.reportConcurrency),
    semaphores.ocr.stats(settings.ocrConcurrency),
    semaphores.backup.stats(settings.backupConcurrency),
  ];
}

// ── Degradation level ───────────────────────────────────────────────────────

export type DegradationLevel = 0 | 1 | 2 | 3;

/**
 * Compute the pressure level from REAL local measurements:
 * process memory against system RAM, and the emergency mode setting.
 * Level: 0 normal, 1 warn (60%), 2 restrict (75%), 3 pause (90%).
 */
export async function degradationLevel(): Promise<{ level: DegradationLevel; reason: string; memoryPercent: number }> {
  // Fresh read: emergency controls must take effect immediately, even across
  // separate route bundles that each hold their own module cache.
  const s = await getCostSettings(true);
  const total = os.totalmem();
  const used = total - os.freemem();
  const memoryPercent = total > 0 ? (used / total) * 100 : 0;

  let level: DegradationLevel = 0;
  let reason = 'normal';
  if (memoryPercent >= s.pausePercent) { level = 3; reason = `memory ${memoryPercent.toFixed(0)}% ≥ ${s.pausePercent}%`; }
  else if (memoryPercent >= s.restrictPercent) { level = 2; reason = `memory ${memoryPercent.toFixed(0)}% ≥ ${s.restrictPercent}%`; }
  else if (memoryPercent >= s.warnPercent) { level = 1; reason = `memory ${memoryPercent.toFixed(0)}% ≥ ${s.warnPercent}%`; }

  const modeLevel: Record<CostSettings['emergencyMode'], DegradationLevel> = { off: 0, restrict: 2, pause: 3, maintenance: 3 };
  const mode = modeLevel[s.emergencyMode];
  if (mode > level) {
    return { level: mode, reason: `emergency mode: ${s.emergencyMode}`, memoryPercent };
  }
  return { level, reason, memoryPercent };
}

/** Expensive operations (exports, OCR, bulk imports) are paused from level 2. */
export async function expensiveOpsAllowed(): Promise<{ allowed: boolean; level: DegradationLevel; reason: string }> {
  const d = await degradationLevel();
  return { allowed: d.level < 2, level: d.level, reason: d.reason };
}
