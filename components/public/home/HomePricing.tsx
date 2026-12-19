'use client';

import { useState } from 'react';
import Link from 'next/link';
import { FiCheck } from 'react-icons/fi';

export interface HomePlan {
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

/** Dark pricing section. All plans and prices come from the DB. */
export default function HomePricing({
  plans,
  title = 'Choose the right plan for your business',
  subtitle = 'Flexible pricing that scales with your needs · GST extra as configured',
  headingTag = 'h2',
}: {
  plans: HomePlan[];
  title?: string;
  subtitle?: string;
  headingTag?: 'h1' | 'h2';
}) {
  const [billing, setBilling] = useState<'monthly' | 'annual'>('monthly');
  const cols = plans.length >= 4 ? 'md:grid-cols-2 xl:grid-cols-4' : 'md:grid-cols-3';
  const Heading = headingTag;

  return (
    <section id="pricing" className="relative w-full py-20 lg:py-24">
      <div className="w-full px-5 sm:px-8 lg:px-12 xl:px-16">
        <div className="mx-auto max-w-3xl text-center">
          <Heading className="text-3xl font-semibold text-white sm:text-4xl lg:text-5xl">{title}</Heading>
          <p className="mx-auto mt-4 max-w-2xl text-base text-slate-400 lg:text-lg">{subtitle}</p>

          <div className="mt-7 inline-flex rounded-full border border-white/10 bg-white/5 p-1.5" role="tablist" aria-label="Billing period">
            {(['monthly', 'annual'] as const).map((period) => (
              <button key={period} onClick={() => setBilling(period)} role="tab" aria-selected={billing === period}
                className={`rounded-full px-6 py-2.5 text-sm font-medium transition-all sm:text-base ${billing === period ? 'bg-gradient-to-r from-blue-500 to-violet-600 text-white shadow-lg shadow-blue-600/25' : 'text-slate-300 hover:text-white'}`}>
                {period === 'monthly' ? 'Monthly' : 'Annual'}
              </button>
            ))}
          </div>
        </div>

        <div className={`mt-14 grid w-full items-stretch gap-6 lg:gap-7 ${cols}`}>
          {plans.map((plan) => {
            const price = billing === 'monthly' ? plan.monthlyPrice : plan.annualPrice;
            const highlight = plan.planKey === 'PROFESSIONAL';
            const limitRows: [string, string][] = [
              ['Users', plan.userLimit != null ? String(plan.userLimit) : 'Custom'],
              ['Warehouses', plan.warehouseLimit != null ? String(plan.warehouseLimit) : 'Custom'],
              ['Storage', plan.storageLimitMb ? `${plan.storageLimitMb} MB` : 'Custom'],
              ['OCR pages', plan.ocrPageLimit != null ? String(plan.ocrPageLimit) : 'Custom'],
            ];

            return (
              <div key={plan.planKey}
                className={`relative flex flex-col rounded-2xl p-7 transition-all ${highlight
                  ? 'border border-violet-400/60 bg-gradient-to-b from-violet-500/20 via-white/[0.04] to-white/[0.02] shadow-2xl shadow-violet-950/50 ring-1 ring-violet-500/30'
                  : 'border border-white/10 bg-white/[0.03] hover:border-white/25 hover:bg-white/[0.05]'}`}>
                {highlight && (
                  <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-gradient-to-r from-blue-500 to-violet-600 px-4 py-1 text-xs font-semibold uppercase tracking-wider text-white shadow-lg shadow-violet-900/40">
                    Most Popular
                  </span>
                )}

                <h3 className="text-xl font-semibold text-white lg:text-2xl">{plan.name}</h3>
                <p className="mt-2 min-h-12 text-sm leading-relaxed text-slate-400 lg:text-base">{plan.tagline}</p>

                <p data-plan-price className="mt-5 text-3xl font-semibold text-white sm:text-4xl">
                  {plan.isCustom ? 'Custom' : formatPrice(price, plan.currency)}
                  {!plan.isCustom && Number(price) > 0 && (
                    <span className="text-base font-normal text-slate-400">/{billing === 'monthly' ? 'month' : 'year'}</span>
                  )}
                </p>
                <p className="mt-2 text-sm text-slate-400">
                  {plan.trialDays}-day trial{Number(plan.gstPercent) > 0 ? ` · GST ${Number(plan.gstPercent)}% extra` : ''}
                </p>

                <div className="my-5 border-t border-white/10" />

                <ul className="space-y-2.5 text-sm lg:text-base">
                  {limitRows.map(([label, value]) => (
                    <li key={label} className="flex justify-between gap-2 text-slate-400">
                      <span>{label}</span><b className="font-medium text-slate-200">{value}</b>
                    </li>
                  ))}
                </ul>

                <ul className="mt-5 flex-1 space-y-2.5 text-sm text-slate-300 lg:text-base">
                  {plan.features.slice(0, 5).map((f) => (
                    <li key={f} className="flex items-start gap-2.5">
                      <FiCheck className="mt-1 h-4 w-4 shrink-0 text-emerald-400" />{f}
                    </li>
                  ))}
                </ul>

                <Link href={plan.isCustom ? '/contact' : '/register?plan='+encodeURIComponent(plan.planKey)}
                  className={`mt-7 block rounded-lg px-5 py-3 text-center text-sm font-medium transition-all lg:text-base ${highlight
                    ? 'bg-gradient-to-r from-blue-500 to-violet-600 text-white shadow-lg shadow-blue-600/25 hover:brightness-110'
                    : 'border border-white/15 bg-white/5 text-slate-100 hover:border-blue-400/60 hover:bg-white/10'}`}>
                  {plan.isCustom ? 'Contact sales' : 'Start registration'}
                </Link>
              </div>
            );
          })}
          {plans.length === 0 && (
            <p className="col-span-full text-center text-base text-slate-400">Plans are being configured by the administrator.</p>
          )}
        </div>

        <p className="mt-8 text-center text-sm text-slate-500">
          Plans and prices are configured live by the platform administrator in the plan catalogue.
        </p>
      </div>
    </section>
  );
}
