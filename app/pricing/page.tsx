import type { Metadata } from 'next';
import { FiCheck } from 'react-icons/fi';
import PublicShell from '@/components/public/home/PublicShell';
import PublicCta from '@/components/public/home/PublicCta';
import HomePricing from '@/components/public/home/HomePricing';
import { getSiteContent, getSitePlans, parseJsonArray } from '@/lib/siteContent';

export const metadata: Metadata = {
  title: 'Pricing - Stock Inventory ERP',
  description: 'Basic, Professional and Enterprise subscription plans for the Stock Inventory ERP Stock Inventory & Procurement ERP.',
  alternates: { canonical: '/pricing' },
};

const STEPS = [
  'Register your company and choose a plan - registration is reviewed before provisioning.',
  'Payments are verified manually by the administrator; there is no online payment gateway.',
  'Monthly and annual periods are supported, with GST applied as configured.',
  'User, warehouse, storage and OCR limits are enforced by the backend, not just the UI.',
  'Enterprise requirements (custom limits or modules) are handled through a quotation.',
];

export default async function PricingPage() {
  const content = await getSiteContent();
  const plans = await getSitePlans();
  const brandName = content['brand.name'] || 'Stock Inventory ERP';

  return (
    <PublicShell brandName={brandName} brandTagline={content['brand.tagline'] || 'Stock Inventory & Procurement ERP'}>
      <div className="w-full border-b border-white/[0.06] bg-white/[0.015]">
        <HomePricing
          headingTag="h1"
          title="Simple, configurable pricing"
          subtitle="Plans are configured by the platform administrator. Prices are shown exactly as configured - no hidden fees, and no online payment gateway is active: subscriptions are verified manually."
          plans={plans.map((p) => ({
            planKey: p.planKey, name: p.name, tagline: p.tagline,
            monthlyPrice: p.monthlyPrice, annualPrice: p.annualPrice, currency: p.currency,
            gstPercent: p.gstPercent, userLimit: p.userLimit, warehouseLimit: p.warehouseLimit,
            storageLimitMb: p.storageLimitMb, ocrPageLimit: p.ocrPageLimit, trialDays: p.trialDays,
            isCustom: p.isCustom, features: parseJsonArray(p.featuresJson),
          }))}
        />
      </div>

      <section className="w-full px-5 py-20 sm:px-8 lg:px-12 xl:px-16">
        <div className="grid w-full gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
          <div>
            <span className="inline-flex rounded-full border border-emerald-400/30 bg-emerald-500/10 px-4 py-1.5 text-sm font-medium text-emerald-300">
              Subscription process
            </span>
            <h2 className="mt-5 text-3xl font-semibold text-white sm:text-4xl">How subscriptions work</h2>
            <p className="mt-4 text-base leading-relaxed text-slate-400 lg:text-lg">
              Transparent, manually verified subscriptions - no automated billing surprises.
            </p>
          </div>
          <ul className="space-y-4">
            {STEPS.map((step) => (
              <li key={step} className="flex items-start gap-4 rounded-2xl border border-white/10 bg-white/[0.03] px-6 py-5">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-300">
                  <FiCheck className="h-4 w-4" />
                </span>
                <span className="text-base leading-relaxed text-slate-200 lg:text-lg">{step}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <PublicCta
        title="Not sure which plan fits?"
        subtitle="Register your company or talk to us about custom limits, modules and enterprise requirements."
      />
    </PublicShell>
  );
}

export const dynamic='force-dynamic'
