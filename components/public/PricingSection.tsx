'use client';

import { useState } from 'react';
import Link from 'next/link';
import { FiCheck } from 'react-icons/fi';

export interface PublicPlan {
  planKey: string; name: string; tagline: string | null;
  monthlyPrice: string; annualPrice: string; currency: string; gstPercent: string;
  userLimit: number | null; warehouseLimit: number | null; storageLimitMb: number | null; ocrPageLimit: number | null;
  trialDays: number; isCustom: number; features: string[];
}

const formatPrice = (amount: string | number, currency: string): string => {
  const n = Number(amount);
  if (!n) return 'On request';
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: currency || 'INR', maximumFractionDigits: 0 }).format(n);
  } catch {
    return `${currency} ${n}`;
  }
};

/** Subscription plans with a monthly / annual billing toggle. All prices come from the DB. */
export default function PricingSection({ plans }: { plans: PublicPlan[] }) {
  const [billing, setBilling] = useState<'monthly' | 'annual'>('monthly');

  return (
    <section id="pricing" className="border-y border-slate-200 bg-[#F8FAFC]">
      <div className="mx-auto w-full max-w-6xl px-4 py-14 sm:px-6">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-[#0F172A] sm:text-3xl">Choose the right plan for your business</h2>
          <p className="mt-2 text-sm text-slate-500">Plans are configured by the platform administrator · GST extra as configured</p>

          <div className="mt-5 inline-flex rounded-full border border-slate-200 bg-white p-1" role="tablist" aria-label="Billing period">
            {(['monthly', 'annual'] as const).map((period) => (
              <button key={period} onClick={() => setBilling(period)} role="tab" aria-selected={billing === period}
                className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${billing === period ? 'bg-[#2563EB] text-white' : 'text-slate-500 hover:text-slate-800'}`}>
                {period === 'monthly' ? 'Monthly' : 'Annual'}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-8 grid items-start gap-4 md:grid-cols-3">
          {plans.map((plan) => {
            const price = billing === 'monthly' ? plan.monthlyPrice : plan.annualPrice;
            const highlight = plan.planKey === 'PROFESSIONAL';
            return (
              <div key={plan.planKey}
                className={`flex flex-col rounded-2xl bg-white p-5 transition-shadow hover:shadow-lg ${highlight ? 'border-2 border-[#2563EB] shadow-lg shadow-blue-600/10' : 'border border-slate-200'}`}>
                {highlight && <span className="mb-1 -mt-2.5 self-start rounded-full bg-[#2563EB] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">Recommended</span>}
                <h3 className="text-base font-bold text-[#0F172A]">{plan.name}</h3>
                <p className="mt-0.5 min-h-8 text-xs text-slate-500">{plan.tagline}</p>
                <p className="mt-3 text-2xl font-bold text-[#0F172A]">
                  {plan.isCustom ? 'Custom' : formatPrice(price, plan.currency)}
                  {!plan.isCustom && Number(price) > 0 && <span className="text-xs font-normal text-slate-400">/{billing === 'monthly' ? 'mo' : 'yr'}</span>}
                </p>
                <p className="text-[11px] text-slate-400">{plan.trialDays}-day trial · {plan.currency}{Number(plan.gstPercent) > 0 ? ` · GST ${Number(plan.gstPercent)}%` : ''}</p>

                <ul className="mt-4 flex-1 space-y-1.5 text-xs text-slate-600">
                  <li className="flex justify-between"><span>Users</span><b>{plan.userLimit ?? 'Custom'}</b></li>
                  <li className="flex justify-between"><span>Warehouses</span><b>{plan.warehouseLimit ?? 'Custom'}</b></li>
                  <li className="flex justify-between"><span>Storage</span><b>{plan.storageLimitMb ? `${plan.storageLimitMb} MB` : 'Custom'}</b></li>
                  <li className="flex justify-between"><span>OCR pages</span><b>{plan.ocrPageLimit ?? 'Custom'}</b></li>
                  {plan.features.slice(0, 5).map((f) => (
                    <li key={f} className="flex items-start gap-1.5 pt-1"><FiCheck className="mt-0.5 shrink-0 text-[#10B981]" />{f}</li>
                  ))}
                </ul>

                <Link href={plan.isCustom ? '/contact' : '/register'}
                  className={`mt-5 block rounded-lg px-4 py-2 text-center text-xs font-semibold transition-colors ${highlight ? 'bg-[#2563EB] text-white hover:bg-blue-700' : 'border border-slate-300 text-slate-700 hover:border-[#2563EB] hover:text-[#2563EB]'}`}>
                  {plan.isCustom ? 'Contact sales' : 'Start registration'}
                </Link>
              </div>
            );
          })}
          {plans.length === 0 && <p className="text-sm text-slate-400">Plans are being configured by the administrator.</p>}
        </div>
      </div>
    </section>
  );
}
