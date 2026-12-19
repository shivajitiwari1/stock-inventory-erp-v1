import type { Metadata } from 'next';
import Link from 'next/link';
import {
  FiCheckCircle, FiActivity, FiShield, FiLayers, FiArrowRight, FiMail,
} from 'react-icons/fi';
import PublicShell from '@/components/public/home/PublicShell';
import PublicCta from '@/components/public/home/PublicCta';
import { getSiteContent } from '@/lib/siteContent';

export const metadata: Metadata = {
  title: 'About Us - Stock Inventory ERP',
  description: 'About Stock Inventory ERP - a locally operated stock inventory and procurement ERP for material-intensive businesses.',
  alternates: { canonical: '/about' },
};

const FOCUS = [
  { icon: FiCheckCircle, tint: 'bg-emerald-500/15 text-emerald-300', title: 'Correctness', desc: 'One central stock engine, atomic postings, no double-counted receipts.' },
  { icon: FiActivity, tint: 'bg-blue-500/15 text-blue-300', title: 'Traceability', desc: 'Every stock change is in an immutable ledger with an audit trail.' },
  { icon: FiShield, tint: 'bg-violet-500/15 text-violet-300', title: 'Isolation', desc: "Each company's data is scoped and checked server-side on every request." },
  { icon: FiLayers, tint: 'bg-amber-500/15 text-amber-300', title: 'Practicality', desc: 'Documents shaped around real material workflows - MREQ, PO, gate entry, GRN/MRN, MIS, returns, counts.' },
];

export default async function AboutPage() {
  const content = await getSiteContent();
  const brandName = content['brand.name'] || 'Stock Inventory ERP';
  const email = content['brand.email'];

  return (
    <PublicShell brandName={brandName} brandTagline={content['brand.tagline'] || 'Stock Inventory & Procurement ERP'}>
      <div className="w-full px-5 py-16 sm:px-8 lg:px-12 lg:py-20 xl:px-16">
        <header className="max-w-4xl">
          <span className="inline-flex rounded-full border border-blue-400/30 bg-blue-500/10 px-4 py-1.5 text-sm font-medium text-blue-300">
            About {brandName}
          </span>
          <h1 className="mt-5 text-4xl font-semibold tracking-tight text-white sm:text-5xl">About Us</h1>
          <p className="mt-6 max-w-3xl text-lg leading-relaxed text-slate-300/85 lg:text-xl">
            {brandName} builds practical ERP software for businesses that live and breathe materials:
            every bag of cement, every metre of cable, every purchase order and every return.
          </p>
        </header>

        <section className="mt-16 w-full">
          <h2 className="text-2xl font-semibold text-white sm:text-3xl">What we focus on</h2>
          <div className="mt-7 grid w-full gap-5 sm:grid-cols-2 xl:grid-cols-4">
            {FOCUS.map(({ icon: Icon, tint, title, desc }) => (
              <div key={title} className="rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.05] to-white/[0.02] p-6 transition-all hover:-translate-y-0.5 hover:border-blue-400/40">
                <span className={`flex h-12 w-12 items-center justify-center rounded-xl ring-1 ring-white/10 ${tint}`}>
                  <Icon className="h-5 w-5" />
                </span>
                <h3 className="mt-5 text-xl font-medium text-white">{title}</h3>
                <p className="mt-2.5 text-base leading-relaxed text-slate-400">{desc}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mt-16 grid w-full gap-8 lg:grid-cols-[0.85fr_1.15fr] lg:gap-14">
          <div>
            <h2 className="text-2xl font-semibold text-white sm:text-3xl">How we operate</h2>
            <p className="mt-4 text-base leading-relaxed text-slate-400 lg:text-lg">
              The platform is operated from India, with local-first deployment options and manual subscription verification.
              We do not publish customer counts, revenue claims or certifications we do not hold.
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-7 lg:p-8">
            <h2 className="text-xl font-semibold text-white sm:text-2xl">Talk to us</h2>
            <p className="mt-3 text-base leading-relaxed text-slate-400">
              Questions about your material workflow, onboarding or custom requirements? Our team is happy to help.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-4">
              <Link href="/contact" className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-blue-500 to-violet-600 px-6 py-3 text-base font-medium text-white shadow-lg shadow-blue-600/25 transition-all hover:brightness-110">
                Contact Us <FiArrowRight />
              </Link>
              {email && (
                <span className="inline-flex items-center gap-2 text-base text-slate-300">
                  <FiMail className="h-4 w-4 text-slate-400" /> {email}
                </span>
              )}
            </div>
          </div>
        </section>
      </div>
      <PublicCta />
    </PublicShell>
  );
}

export const dynamic='force-dynamic'
