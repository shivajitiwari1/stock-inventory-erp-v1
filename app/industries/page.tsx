import type { Metadata } from 'next';
import {
  FiTool, FiSettings, FiShoppingBag, FiTruck, FiLayers, FiHome, FiTrendingUp, FiGrid,
} from 'react-icons/fi';
import PublicShell from '@/components/public/home/PublicShell';
import PublicCta from '@/components/public/home/PublicCta';
import WarehouseArt from '@/components/public/home/WarehouseArt';
import { getSiteContent } from '@/lib/siteContent';

export const metadata: Metadata = {
  title: 'Industries - Stock Inventory ERP',
  description: 'ERP for construction, manufacturing, retail, logistics, engineering, real estate and trading businesses.',
  alternates: { canonical: '/industries' },
};

const INDUSTRIES: { name: string; desc: string; icon: typeof FiTool; tint: string }[] = [
  { name: 'Construction and Infrastructure', desc: 'Site-wise material receipts, contractor issues, project consumption and multi-warehouse stock.', icon: FiTool, tint: 'bg-amber-500/15 text-amber-300' },
  { name: 'Manufacturing', desc: 'Raw material procurement, goods receipt with quality inspection, issue to production and returns.', icon: FiSettings, tint: 'bg-blue-500/15 text-blue-300' },
  { name: 'Retail and Wholesale', desc: 'Supplier management, purchase orders, receipts and stock valuation across warehouses.', icon: FiShoppingBag, tint: 'bg-emerald-500/15 text-emerald-300' },
  { name: 'Logistics and Warehousing', desc: 'In-transit transfers, gate entries, dispatch/receipt actors and stock ledger reconciliation.', icon: FiTruck, tint: 'bg-sky-500/15 text-sky-300' },
  { name: 'Engineering and EPC', desc: 'Project and site masters, MREQ to PO workflow, BOQ-style material tracking and approvals.', icon: FiLayers, tint: 'bg-violet-500/15 text-violet-300' },
  { name: 'Real Estate', desc: 'Project-level material control, contractor consumption and cost visibility per site.', icon: FiHome, tint: 'bg-rose-500/15 text-rose-300' },
  { name: 'Industrial Trading', desc: 'Supplier invoices, 3-way matching, purchase returns and DMR receipt registers.', icon: FiTrendingUp, tint: 'bg-cyan-500/15 text-cyan-300' },
  { name: 'Other Businesses', desc: 'Configurable masters, units and document types adapt to many inventory-driven operations.', icon: FiGrid, tint: 'bg-indigo-500/15 text-indigo-300' },
];

export default async function IndustriesPage() {
  const content = await getSiteContent();
  const brandName = content['brand.name'] || 'Stock Inventory ERP';

  return (
    <PublicShell brandName={brandName} brandTagline={content['brand.tagline'] || 'Stock Inventory & Procurement ERP'}>
      <section className="w-full px-5 pb-16 pt-16 sm:px-8 lg:px-12 lg:pt-20 xl:px-16">
        <div className="grid w-full items-center gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14">
          <header className="min-w-0">
            <span className="inline-flex rounded-full border border-blue-400/30 bg-blue-500/10 px-4 py-1.5 text-sm font-medium text-blue-300">
              Industries we serve
            </span>
            <h1 className="mt-5 text-4xl font-semibold tracking-tight text-white sm:text-5xl">Built for the way your industry works</h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-300/85 lg:text-lg">
              The ERP is built around generic material, project and warehouse concepts, so it adapts across these industries without hardcoding one customer&apos;s process.
            </p>
          </header>
          <div className="relative min-h-[300px] overflow-hidden rounded-3xl border border-white/10 shadow-2xl shadow-black/50">
            <div className="absolute inset-0">
              <WarehouseArt />
            </div>
            <span className="absolute bottom-4 left-4 rounded-full border border-white/10 bg-black/40 px-3.5 py-1.5 text-xs font-medium text-slate-300 backdrop-blur">
              Illustrative warehouse visual
            </span>
          </div>
        </div>
      </section>

      <section className="w-full px-5 pb-20 sm:px-8 lg:px-12 xl:px-16">
        <div className="grid w-full gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {INDUSTRIES.map(({ name, desc, icon: Icon, tint }) => (
            <div key={name} className="flex flex-col rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.05] to-white/[0.02] p-6 transition-all hover:-translate-y-0.5 hover:border-blue-400/40">
              <span className={`flex h-12 w-12 items-center justify-center rounded-xl ring-1 ring-white/10 ${tint}`}>
                <Icon className="h-5 w-5" />
              </span>
              <h2 className="mt-5 text-xl font-medium text-white">{name}</h2>
              <p className="mt-2.5 text-base leading-relaxed text-slate-400">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      <PublicCta
        title="See how the workflow fits your operations"
        subtitle="We will walk through material receipts, procurement and approvals using your own material workflow."
      />
    </PublicShell>
  );
}

export const dynamic='force-dynamic'
