import { NextResponse } from 'next/server';
import { getSiteContent, getSitePlans, parseFaqs } from '@/lib/siteContent';
import { handleApiError } from '@/lib/rbac';

/** Public site content + active plans (no auth). Never exposes internal settings. */
export async function GET() {
  try {
    const [content, plans] = await Promise.all([getSiteContent(), getSitePlans()]);
    return NextResponse.json({
      content,
      faqs: parseFaqs(content.faqs),
      plans: plans.map((p) => ({
        planKey: p.planKey, name: p.name, tagline: p.tagline,
        monthlyPrice: p.monthlyPrice, annualPrice: p.annualPrice, currency: p.currency,
        gstPercent: p.gstPercent, userLimit: p.userLimit, warehouseLimit: p.warehouseLimit,
        storageLimitMb: p.storageLimitMb, ocrPageLimit: p.ocrPageLimit, trialDays: p.trialDays,
        isCustom: p.isCustom, features: p.featuresJson ? JSON.parse(p.featuresJson) : [],
      })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
