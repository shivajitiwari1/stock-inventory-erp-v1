import { query as d1Query } from './controlDb';

/** Server helper: all editable public content as key → value. */
export async function getSiteContent(): Promise<Record<string, string>> {
  try {
    const rows = await d1Query<{ contentKey: string; contentValue: string | null }>('SELECT contentKey, contentValue FROM site_content');
    return Object.fromEntries(rows.map((r) => [r.contentKey, r.contentValue ?? '']));
  } catch {
    return {};
  }
}

export interface SitePlan {
  id: string; planKey: string; name: string; tagline: string | null;
  monthlyPrice: string; annualPrice: string; currency: string; gstPercent: string;
  userLimit: number | null; warehouseLimit: number | null; storageLimitMb: number | null; ocrPageLimit: number | null;
  modulesJson: string | null; featuresJson: string | null; trialDays: number;
  isCustom: number; isActive: number; sortOrder: number;
}

export async function getSitePlans(): Promise<SitePlan[]> {
  try {
    return await d1Query<SitePlan>('SELECT * FROM site_plans WHERE isActive = 1 ORDER BY sortOrder ASC');
  } catch {
    return [];
  }
}

export function parseJsonArray(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function formatPrice(amount: string | number, currency: string): string {
  const n = Number(amount);
  if (!n) return 'On request';
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: currency || 'INR', maximumFractionDigits: 0 }).format(n);
  } catch {
    return `${currency} ${n}`;
  }
}

/** FAQ entries stored as JSON in site_content. */
export function parseFaqs(raw: string | undefined): { q: string; a: string }[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((f) => f && typeof f.q === 'string' && typeof f.a === 'string')
      .map((f) => ({ q: f.q.slice(0, 300), a: f.a.slice(0, 2000) }));
  } catch {
    return [];
  }
}
