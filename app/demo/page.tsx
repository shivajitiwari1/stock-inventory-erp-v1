import type { Metadata } from 'next';
import { FiCheck } from 'react-icons/fi';
import PublicShell from '@/components/public/home/PublicShell';
import { DemoFormDark } from '@/components/public/home/PublicFormsDark';
import { getSiteContent } from '@/lib/siteContent';

export const metadata: Metadata = {
  title: 'Book a Demo - Stock Inventory ERP',
  description: 'Request a guided demo of the Stock Inventory ERP Stock Inventory & Procurement ERP.',
  alternates: { canonical: '/demo' },
};

const DEMO_POINTS = [
  'Material receipts with MRN and GRN traceability against purchase orders.',
  'Procurement flow from requisition and approval through purchase order.',
  'Multi-warehouse stock visibility, approvals and reporting.',
];

export default async function DemoPage() {
  const content = await getSiteContent();
  const brandName = content['brand.name'] || 'Stock Inventory ERP';

  return (
    <PublicShell brandName={brandName} brandTagline={content['brand.tagline'] || 'Stock Inventory & Procurement ERP'}>
      <div className="w-full px-5 py-16 sm:px-8 lg:px-12 lg:py-20 xl:px-16">
        <div className="grid w-full items-start gap-12 lg:grid-cols-[1fr_1.05fr] lg:gap-16">
          <div className="min-w-0 lg:pt-4">
            <span className="inline-flex rounded-full border border-blue-400/30 bg-blue-500/10 px-4 py-1.5 text-sm font-medium text-blue-300">
              Guided walkthrough
            </span>
            <h1 className="mt-5 text-4xl font-semibold tracking-tight text-white sm:text-5xl">Book a Demo</h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-300/85 lg:text-lg">
              See the material receipt, procurement and approval workflows on a guided walkthrough.
            </p>
            <ul className="mt-8 space-y-4">
              {DEMO_POINTS.map((point) => (
                <li key={point} className="flex items-start gap-3.5 text-base leading-relaxed text-slate-300">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-300">
                    <FiCheck className="h-3.5 w-3.5" />
                  </span>
                  {point}
                </li>
              ))}
            </ul>
            <div className="mt-8 rounded-2xl border border-white/10 bg-white/[0.03] p-5 text-sm leading-relaxed text-slate-400">
              Prefer to write to us directly? Use the <a href="/contact" className="text-blue-300 hover:underline">contact page</a> or review the <a href="/pricing" className="text-blue-300 hover:underline">subscription plans</a>.
            </div>
          </div>

          <div className="min-w-0 rounded-3xl border border-white/10 bg-gradient-to-b from-white/[0.06] to-white/[0.02] p-7 shadow-2xl shadow-black/40 sm:p-9">
            <h2 className="text-2xl font-semibold text-white">Request a demo</h2>
            <p className="mt-2 mb-7 text-base text-slate-400">Tell us what you would like to see and we will schedule a walkthrough.</p>
            <DemoFormDark />
          </div>
        </div>
      </div>
    </PublicShell>
  );
}

export const dynamic='force-dynamic'
