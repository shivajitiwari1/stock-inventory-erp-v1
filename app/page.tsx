import type { Metadata } from 'next';
import type { CSSProperties } from 'react';
import Link from 'next/link';
import {
  FiArrowRight, FiCheck, FiCheckCircle, FiClipboard, FiPackage, FiShoppingCart,
  FiBox, FiTruck, FiFileText, FiBarChart2, FiShield, FiKey, FiActivity,
  FiDatabase, FiTool, FiSettings, FiLayers, FiShoppingBag, FiChevronRight,
} from 'react-icons/fi';
import HomeNav from '@/components/public/home/HomeNav';
import HomeFooter from '@/components/public/home/HomeFooter';
import HomeDashboard from '@/components/public/home/HomeDashboard';
import HomePricing from '@/components/public/home/HomePricing';
import HomeFaq from '@/components/public/home/HomeFaq';
import HomeMotion from '@/components/public/home/HomeMotion';
import WarehouseArt from '@/components/public/home/WarehouseArt';
import ProductCredit from '@/components/public/home/ProductCredit';
import OcrDemo from '@/components/public/OcrDemo';
import { getSiteContent, getSitePlans, parseFaqs, parseJsonArray } from '@/lib/siteContent';

export async function generateMetadata(): Promise<Metadata> {
  const content = await getSiteContent();
  const brandName = content['brand.name'] || 'Medhavya';
  return {
    title: content['seo.defaultTitle'] || `${brandName} - Inventory & Procurement`,
    description: content['seo.defaultDescription'] || 'Manage materials, purchase orders, goods receipts, warehouses, suppliers and approvals from one secure ERP platform.',
    alternates: { canonical: '/' },
  };
}

/** Edge-to-edge 100% width container: fluid gutters, no max-width constraint. */
const container = 'w-full px-5 sm:px-8 lg:px-12 xl:px-16';

const TRUST = [
  { icon: FiShoppingCart, title: 'Purchase Orders', desc: 'Create & manage POs', tint: 'bg-blue-500/15 text-blue-300' },
  { icon: FiPackage, title: 'Goods Receipts', desc: 'Record MRN & GRN', tint: 'bg-emerald-500/15 text-emerald-300' },
  { icon: FiBox, title: 'Inventory', desc: 'Live stock balances', tint: 'bg-violet-500/15 text-violet-300' },
  { icon: FiCheckCircle, title: 'Approvals', desc: 'Multi-level workflows', tint: 'bg-amber-500/15 text-amber-300' },
];

const WORKFLOW = [
  { step: '01', label: 'Requisition', icon: FiClipboard, tint: 'bg-blue-500/15 text-blue-300' },
  { step: '02', label: 'Approval', icon: FiCheckCircle, tint: 'bg-emerald-500/15 text-emerald-300' },
  { step: '03', label: 'Purchase Order', icon: FiShoppingCart, tint: 'bg-violet-500/15 text-violet-300' },
  { step: '04', label: 'Goods Receipt', icon: FiPackage, tint: 'bg-amber-500/15 text-amber-300' },
  { step: '05', label: 'Stock', icon: FiBox, tint: 'bg-sky-500/15 text-sky-300' },
  { step: '06', label: 'Material Issue', icon: FiTruck, tint: 'bg-rose-500/15 text-rose-300' },
  { step: '07', label: 'Reports', icon: FiBarChart2, tint: 'bg-indigo-500/15 text-indigo-300' },
];

const OPERATIONS = [
  { icon: FiShoppingCart, tint: 'bg-blue-500/15 text-blue-300', title: 'Procurement', desc: 'Supplier management, RFQs, quotations, purchase orders and the complete purchase lifecycle.' },
  { icon: FiBox, tint: 'bg-emerald-500/15 text-emerald-300', title: 'Inventory & Warehouses', desc: 'Multi-warehouse stock with available, reserved, damaged and lost buckets - never negative.' },
  { icon: FiPackage, tint: 'bg-violet-500/15 text-violet-300', title: 'MRN & GRN', desc: 'Record material receipts against purchase orders with full traceability from gate to ledger.' },
  { icon: FiTruck, tint: 'bg-amber-500/15 text-amber-300', title: 'Material Issue & Returns', desc: 'Issue material to projects and contractors, and route returns to usable, damaged or scrap.' },
  { icon: FiFileText, tint: 'bg-sky-500/15 text-sky-300', title: 'OCR & Documents', desc: 'Local OCR extracts receipt fields for human verification; attachments are stored privately.' },
  { icon: FiBarChart2, tint: 'bg-indigo-500/15 text-indigo-300', title: 'Reports & Analytics', desc: 'Purchase, valuation, supplier, project and contractor registers driven by real data.' },
];

const INDUSTRIES = [
  { name: 'Construction & Infrastructure', icon: FiTool, tint: 'bg-amber-500/15 text-amber-300' },
  { name: 'Manufacturing', icon: FiSettings, tint: 'bg-blue-500/15 text-blue-300' },
  { name: 'Engineering & EPC', icon: FiLayers, tint: 'bg-violet-500/15 text-violet-300' },
  { name: 'Retail & Wholesale', icon: FiShoppingBag, tint: 'bg-emerald-500/15 text-emerald-300' },
  { name: 'Logistics & Warehousing', icon: FiTruck, tint: 'bg-sky-500/15 text-sky-300' },
];

const SECURITY = [
  { icon: FiShield, tint: 'bg-blue-500/15 text-blue-300', title: 'Company data isolation', desc: 'Every record is company-scoped and enforced server-side.' },
  { icon: FiKey, tint: 'bg-violet-500/15 text-violet-300', title: 'Role-based access', desc: 'Module and action permissions per role, enforced by the API.' },
  { icon: FiActivity, tint: 'bg-emerald-500/15 text-emerald-300', title: 'Audit trail', desc: 'Sensitive actions are logged with actor and outcome.' },
  { icon: FiDatabase, tint: 'bg-sky-500/15 text-sky-300', title: 'Backup & restore', desc: 'Verified database and attachment backups with restore drills.' },
  { icon: FiCheckCircle, tint: 'bg-amber-500/15 text-amber-300', title: 'Maker-checker approvals', desc: 'Configurable chains; self-approval is blocked.' },
];

const GRID_STYLE = {
  backgroundImage:
    'linear-gradient(to right, rgba(255,255,255,0.04) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.04) 1px, transparent 1px)',
  backgroundSize: '56px 56px',
  maskImage: 'radial-gradient(ellipse 80% 60% at 50% 25%, black, transparent 80%)',
  WebkitMaskImage: 'radial-gradient(ellipse 80% 60% at 50% 25%, black, transparent 80%)',
};

/** Inline stagger delay for scroll-reveal elements. */
const revealDelay = (ms: number): CSSProperties => ({ '--reveal-delay': `${ms}ms` } as CSSProperties);

export default async function HomePage() {
  const content = await getSiteContent();
  const plans = await getSitePlans();
  const faqs = parseFaqs(content.faqs);
  const brandName = content['brand.name'] || 'Stock Inventory ERP';

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: brandName,
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web',
    description: content['seo.defaultDescription'] || '',
  };

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-[#070B18] text-white selection:bg-blue-500/40">
      {/* Ambient background glows (animated drift + twinkling particles) */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[900px] w-full overflow-hidden" aria-hidden="true">
        <div className="absolute inset-0" style={GRID_STYLE} />
        <div className="absolute -top-44 left-1/2 h-[600px] w-[1100px] -translate-x-1/2">
          <div className="animate-blob h-full w-full rounded-full bg-blue-600/25 blur-[150px]" />
        </div>
        <div className="animate-blob absolute right-[-6%] top-24 h-[460px] w-[460px] rounded-full bg-violet-600/25 blur-[140px]" style={{ animationDelay: '-6s' }} />
        <div className="animate-blob absolute left-[-6%] top-72 h-[380px] w-[380px] rounded-full bg-emerald-500/10 blur-[130px]" style={{ animationDelay: '-11s' }} />
        <span className="animate-twinkle absolute left-[9%] top-44 h-1.5 w-1.5 rounded-full bg-blue-300/70" />
        <span className="animate-twinkle absolute left-[41%] top-24 h-1 w-1 rounded-full bg-violet-300/70" style={{ animationDelay: '1.2s' }} />
        <span className="animate-twinkle absolute right-[11%] top-64 h-2 w-2 rounded-full bg-emerald-300/50" style={{ animationDelay: '2.1s' }} />
        <span className="animate-twinkle absolute right-[33%] top-36 h-1 w-1 rounded-full bg-blue-200/60" style={{ animationDelay: '0.6s' }} />
      </div>

      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <HomeNav brandName={brandName} />
      <HomeMotion />

      <main className="relative z-10 w-full">
        {/* ── Hero (full width, 100vw) ─────────────────────────── */}
        <section className="relative w-full overflow-hidden">
          <div className={`${container} grid items-center gap-12 py-14 lg:min-h-[600px] lg:grid-cols-[1fr_1.05fr] lg:gap-10 lg:py-16 xl:gap-16 2xl:min-h-[660px]`}>
            <div className="min-w-0">
              <span className="inline-flex animate-fade-up items-center gap-2.5 rounded-full border border-white/15 bg-white/5 px-4 py-2 text-xs font-medium text-slate-200 backdrop-blur sm:text-sm">
                <span className="h-2 w-2 animate-pulse-ring rounded-full bg-emerald-400" />
                Enterprise ERP for Inventory &amp; Procurement
              </span>
              {content['announcement.text']&&<p>{content['announcement.text']}</p>}
              <h1 className="mt-5 animate-fade-up text-4xl font-semibold leading-[1.1] tracking-tight delay-75 sm:text-5xl lg:text-5xl xl:text-6xl">
                {content['hero.headline']||'Inventory and procurement, in one place.'}
              </h1>
              <p className="mt-6 max-w-2xl animate-fade-up text-lg leading-relaxed text-slate-300/85 delay-150 lg:text-xl">
                {content['hero.description'] || 'Manage materials, purchase orders, goods receipts, warehouses, suppliers and approvals from one secure ERP platform built for real material workflows.'}
              </p>
              <div className="mt-8 flex animate-fade-up flex-wrap gap-4 delay-225">
                <Link href="/demo" className="btn-shine inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-blue-500 to-violet-600 px-7 py-3.5 text-base font-medium text-white shadow-lg shadow-blue-600/30 transition-all hover:-translate-y-0.5 hover:brightness-110">
                  Book a Demo <FiArrowRight />
                </Link>
                <Link href="/features" className="rounded-lg border border-white/15 bg-white/5 px-7 py-3.5 text-base font-medium text-slate-100 backdrop-blur transition-colors hover:border-white/30 hover:bg-white/10">
                  Explore Features
                </Link>
              </div>
              <div className="mt-8 flex animate-fade-up flex-wrap items-center gap-x-7 gap-y-2.5 text-sm text-slate-400 delay-300 lg:text-base">
                <span className="flex items-center gap-2"><FiCheck className="text-emerald-400" /> Local OCR</span>
                <span className="flex items-center gap-2"><FiCheck className="text-emerald-400" /> Multi-warehouse stock</span>
                <span className="flex items-center gap-2"><FiCheck className="text-emerald-400" /> Maker-checker approvals</span>
              </div>
            </div>

            <div className="min-w-0 animate-fade-up delay-150">
              <HomeDashboard />
            </div>
          </div>

          {/* Full-width trust band */}
          <div className="w-full border-y border-white/[0.06] bg-white/[0.02]">
            <div className={`${container} grid grid-cols-2 gap-4 py-7 lg:grid-cols-4 lg:gap-6`} data-reveal>
              {TRUST.map(({ icon: Icon, title, desc, tint }) => (
                <div key={title} className="flex items-center gap-4 rounded-xl border border-white/10 bg-white/[0.03] px-5 py-4 backdrop-blur transition-colors hover:border-blue-400/40 hover:bg-white/[0.05]">
                  <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${tint}`}>
                    <Icon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-base font-medium text-slate-100 lg:text-lg">{title}</p>
                    <p className="truncate text-sm text-slate-400">{desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── Workflow ─────────────────────────────────────────── */}
        <section className={`${container} w-full py-16 lg:py-20`}>
          <div className="text-center" data-reveal>
            <h2 className="text-3xl font-semibold text-white sm:text-4xl lg:text-5xl">One connected material workflow</h2>
            <p className="mt-3 text-base text-slate-400 lg:text-lg">From site requirement to reconciled stock - every step is a real ERP document.</p>
          </div>
          <div className="mt-12 grid w-full grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-7" data-reveal style={revealDelay(90)}>
            {WORKFLOW.map(({ step, label, icon: Icon, tint }) => (
              <div key={label} className="relative flex flex-col gap-5 rounded-2xl border border-white/10 bg-white/[0.04] p-5 shadow-sm transition-all hover:-translate-y-1 hover:border-blue-400/40 hover:bg-white/[0.07] lg:p-6">
                <span className="absolute right-4 top-4 text-xs font-semibold tracking-wider text-slate-600">{step}</span>
                <span className={`flex h-12 w-12 items-center justify-center rounded-xl ${tint} ring-1 ring-white/10`}>
                  <Icon className="h-5 w-5" />
                </span>
                <span className="text-sm font-medium leading-snug text-slate-100 sm:text-base lg:text-lg">{label}</span>
              </div>
            ))}
          </div>
        </section>

        {/* ── Operations ───────────────────────────────────────── */}
        <section className="w-full border-y border-white/[0.06] bg-white/[0.015]">
          <div className={`${container} py-20 lg:py-24`}>
            <div className="mx-auto max-w-3xl text-center" data-reveal>
              <h2 className="text-3xl font-semibold text-white sm:text-4xl lg:text-5xl">Everything your operations need</h2>
              <p className="mt-4 text-base text-slate-400 lg:text-lg">Powerful modules covering the complete inventory and procurement lifecycle - implemented, nothing advertised that does not exist.</p>
            </div>
            <div className="mt-14 grid w-full gap-6 md:grid-cols-2 lg:grid-cols-3 lg:gap-7" data-reveal style={revealDelay(90)}>
              {OPERATIONS.map(({ icon: Icon, title, desc, tint }) => (
                <div key={title} className="group relative rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.06] to-white/[0.02] p-7 transition-all hover:-translate-y-1 hover:border-blue-400/40 hover:shadow-xl hover:shadow-blue-950/40">
                  <div className="flex items-start justify-between">
                    <span className={`flex h-14 w-14 items-center justify-center rounded-2xl transition-transform duration-300 group-hover:scale-110 ${tint} ring-1 ring-white/10`}>
                      <Icon className="h-6 w-6" />
                    </span>
                    <Link href="/features" aria-label={`Learn more about ${title}`} className="rounded-lg p-2 text-slate-500 opacity-0 transition-all hover:bg-white/10 hover:text-white group-hover:opacity-100">
                      <FiArrowRight className="h-5 w-5" />
                    </Link>
                  </div>
                  <h3 className="mt-6 text-xl font-medium text-white">{title}</h3>
                  <p className="mt-3 text-base leading-relaxed text-slate-400">{desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── Industries (full width split) ────────────────────── */}
        <section className={`${container} grid w-full grid-cols-1 items-stretch gap-10 py-20 lg:grid-cols-[48%_1fr] lg:gap-14 lg:py-24`}>
          <div className="relative min-h-[340px] overflow-hidden rounded-3xl border border-white/10 shadow-2xl shadow-black/50 lg:min-h-full" data-reveal>
            <div className="absolute inset-0">
              <WarehouseArt />
            </div>
            <span className="absolute bottom-4 left-4 rounded-full border border-white/10 bg-black/40 px-3.5 py-1.5 text-xs font-medium text-slate-300 backdrop-blur">
              Illustrative warehouse visual
            </span>
          </div>
          <div className="flex min-w-0 flex-col justify-center" data-reveal style={revealDelay(110)}>
            <span className="inline-flex self-start rounded-full border border-blue-400/30 bg-blue-500/10 px-4 py-1.5 text-sm font-medium text-blue-300">
              Industries we serve
            </span>
            <h2 className="mt-4 text-3xl font-semibold text-white sm:text-4xl lg:text-5xl">Built for the way your industry works</h2>
            <p className="mt-4 max-w-3xl text-base leading-relaxed text-slate-400 lg:text-lg">
              Flexible masters, projects and warehouses - adaptable to your material workflows without hardcoding one customer&apos;s process.
            </p>
            <div className="mt-8 grid w-full gap-4 sm:grid-cols-2">
              {INDUSTRIES.map(({ name, icon: Icon, tint }) => (
                <Link key={name} href="/industries"
                  className="group flex items-center gap-4 rounded-xl border border-white/10 bg-white/[0.03] px-5 py-4 transition-all hover:border-blue-400/40 hover:bg-white/[0.06]">
                  <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${tint}`}>
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="text-base font-medium text-slate-100 group-hover:text-white lg:text-lg">{name}</span>
                  <FiChevronRight className="ml-auto h-5 w-5 shrink-0 text-slate-500 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-300" />
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* ── OCR / Document intelligence ──────────────────────── */}
        <section className="w-full border-y border-white/[0.06] bg-white/[0.015]">
          <div className={`${container} py-20 lg:py-24`}>
            <div className="mx-auto max-w-3xl text-center" data-reveal>
              <span className="text-sm font-medium uppercase tracking-wider text-emerald-300">Document intelligence</span>
              <h2 className="mt-3 text-3xl font-semibold text-white sm:text-4xl lg:text-5xl">From paper to verified records</h2>
              <p className="mt-5 text-base leading-relaxed text-slate-400 lg:text-lg">
                Physical receipts are scanned locally with Tesseract OCR. Header fields and material
                lines are extracted with confidence indicators, then a human verifies every value
                against the original document. Nothing is invented, and nothing is posted to stock
                automatically.
              </p>
            </div>
            <div className="mt-12 w-full" data-reveal style={revealDelay(100)}>
              <OcrDemo />
            </div>
            <div className="mt-7 flex w-full flex-wrap items-center justify-center gap-x-8 gap-y-3 text-sm text-slate-400" data-reveal style={revealDelay(160)}>
              {['Runs fully on your own server - no external OCR API', 'Low-confidence values highlighted for review', 'Duplicate uploads detected by file hash', 'Original scan preserved unmodified'].map((item) => (
                <span key={item} className="flex items-center gap-2"><FiCheck className="shrink-0 text-emerald-400" />{item}</span>
              ))}
            </div>
          </div>
        </section>

        {/* ── Security band ────────────────────────────────────── */}
        <section className={`${container} w-full py-16 lg:py-20`}>
          <div className="w-full overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-r from-[#0B1230] via-[#0A0F24] to-[#140F2F] px-6 py-10 sm:px-10 lg:py-12" data-reveal>
            <div className="max-w-3xl">
              <h2 className="text-2xl font-semibold text-white sm:text-3xl lg:text-4xl">Secure, controlled and reliable</h2>
              <p className="mt-3 text-base text-slate-400 lg:text-lg">Enterprise-grade controls enforced by the server on every request - not just in the UI.</p>
            </div>
            <div className="mt-9 grid w-full grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-5">
              {SECURITY.map(({ icon: Icon, tint, title, desc }) => (
                <div key={title} className="rounded-xl border border-white/10 bg-white/[0.04] p-6 transition-all hover:-translate-y-0.5 hover:border-white/20 hover:bg-white/[0.07]">
                  <span className={`flex h-11 w-11 items-center justify-center rounded-lg ${tint}`}>
                    <Icon className="h-5 w-5" />
                  </span>
                  <p className="mt-4 text-base font-medium text-white">{title}</p>
                  <p className="mt-2 text-sm leading-relaxed text-slate-400">{desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── Pricing ──────────────────────────────────────────── */}
        <div className="w-full border-y border-white/[0.06] bg-white/[0.015]" data-reveal>
          <HomePricing plans={plans.map((p) => ({
            planKey: p.planKey, name: p.name, tagline: p.tagline,
            monthlyPrice: p.monthlyPrice, annualPrice: p.annualPrice, currency: p.currency,
            gstPercent: p.gstPercent, userLimit: p.userLimit, warehouseLimit: p.warehouseLimit,
            storageLimitMb: p.storageLimitMb, ocrPageLimit: p.ocrPageLimit, trialDays: p.trialDays,
            isCustom: p.isCustom, features: parseJsonArray(p.featuresJson),
          }))} />
        </div>

        {/* ── FAQ ──────────────────────────────────────────────── */}
        <section className={`${container} grid w-full grid-cols-1 gap-10 py-20 lg:grid-cols-[34%_1fr] lg:gap-14 lg:py-24`}>
          <div data-reveal>
            <h2 className="text-3xl font-semibold text-white sm:text-4xl lg:text-5xl">Frequently asked questions</h2>
            <p className="mt-5 max-w-md text-base leading-relaxed text-slate-400 lg:text-lg">
              Quick answers to common questions about {brandName}, approvals, warehouses and data security.
            </p>
            <Link href="/support" className="mt-6 inline-flex items-center gap-2 text-base font-medium text-blue-300 hover:text-blue-200 hover:underline">
              More support <FiArrowRight />
            </Link>
          </div>
          <div className="min-w-0" data-reveal style={revealDelay(100)}>
            <HomeFaq faqs={faqs} />
          </div>
        </section>

        {/* ── CTA ──────────────────────────────────────────────── */}
        <section className={`${container} w-full`}>
          <div className="animate-gradient relative my-6 w-full overflow-hidden rounded-3xl bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 px-6 py-14 text-center shadow-2xl shadow-blue-950/40 sm:px-10 lg:py-16" data-reveal>
            <div className="animate-float-slow pointer-events-none absolute -left-16 -top-20 h-64 w-64 rounded-full bg-white/15 blur-3xl" aria-hidden="true" />
            <div className="animate-float-slow pointer-events-none absolute -bottom-24 -right-10 h-72 w-72 rounded-full bg-fuchsia-400/25 blur-3xl" style={{ animationDelay: '-3s' }} aria-hidden="true" />
            <div className="relative mx-auto max-w-3xl">
              <h2 className="text-3xl font-semibold text-white sm:text-4xl lg:text-5xl">Ready to simplify your inventory?</h2>
              <p className="mt-4 text-base text-blue-100/90 lg:text-lg">Create a company account or talk to us about your material workflow.</p>
              <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
                <Link href="/demo" className="inline-flex items-center gap-2 rounded-lg bg-white px-7 py-3.5 text-base font-medium text-[#0B1026] shadow-lg shadow-blue-950/20 transition-transform hover:-translate-y-0.5">
                  Book a Demo <FiArrowRight />
                </Link>
                <Link href="/register" className="rounded-lg border border-white/40 bg-white/10 px-7 py-3.5 text-base font-medium text-white backdrop-blur transition-colors hover:bg-white/20">
                  Register Company
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <HomeFooter brandName={brandName} brandTagline={content['brand.tagline'] || 'Stock Inventory & Procurement ERP'} />

      {/* Bottom-left product credit, matching the login / register pages */}
      <ProductCredit className="pointer-events-none fixed bottom-4 left-4 z-40 sm:left-6" />
    </div>
  );
}

export const dynamic='force-dynamic'
