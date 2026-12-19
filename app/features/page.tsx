import type { Metadata } from 'next';
import {
  FiShoppingCart, FiBox, FiPackage, FiSettings, FiCheckCircle,
} from 'react-icons/fi';
import PublicShell from '@/components/public/home/PublicShell';
import PublicCta from '@/components/public/home/PublicCta';
import { getSiteContent } from '@/lib/siteContent';

export const metadata: Metadata = {
  title: 'Features - Stock Inventory ERP',
  description: 'Inventory, procurement, material management, warehouse operations, approvals, OCR and reporting features of the Stock Inventory ERP.',
  alternates: { canonical: '/features' },
};

const GROUP_ICONS: Record<string, { icon: typeof FiShoppingCart; tint: string }> = {
  'Procurement': { icon: FiShoppingCart, tint: 'bg-blue-500/15 text-blue-300' },
  'Material Management': { icon: FiBox, tint: 'bg-emerald-500/15 text-emerald-300' },
  'Warehouse & Inventory': { icon: FiPackage, tint: 'bg-violet-500/15 text-violet-300' },
  'Platform': { icon: FiSettings, tint: 'bg-amber-500/15 text-amber-300' },
};

const GROUPS: { title: string; items: { name: string; desc: string; available: boolean }[] }[] = [
  {
    title: 'Procurement', items: [
      { name: 'Purchase Requisition', desc: 'Raise requirements from shortages or directly and route them for approval.', available: true },
      { name: 'RFQ & Supplier Quotations', desc: 'Request quotes and record supplier offers against RFQ lines.', available: true },
      { name: 'Quotation Comparison', desc: 'Compare offers line by line with the lowest rate highlighted.', available: true },
      { name: 'Purchase Order', desc: 'Multi-line POs with ordered/received/accepted counters and partial receipts.', available: true },
      { name: 'Purchase Return', desc: 'Return material to the supplier with a cap on accepted quantities.', available: true },
      { name: 'Supplier Invoices', desc: 'Record supplier bills with PO-GRN-Invoice matching flags.', available: true },
    ],
  },
  {
    title: 'Material Management', items: [
      { name: 'Material Requisition (MREQ)', desc: 'Request material with project/site context and maker-checker approval.', available: true },
      { name: 'Material Reservation', desc: 'Hold stock for a project without moving it physically; release returns it.', available: true },
      { name: 'Material Issue Slip (MIS)', desc: 'Issue material to contractors with stock deducted on posting.', available: true },
      { name: 'Material Return Note (MRTN)', desc: 'Return usable, damaged or scrap material into the correct stock buckets.', available: true },
      { name: 'Material Consumption', desc: 'Issued vs returned vs consumed per contractor and project.', available: true },
    ],
  },
  {
    title: 'Warehouse & Inventory', items: [
      { name: 'Gate Entry', desc: 'Record vehicles and challans at the gate without touching stock.', available: true },
      { name: 'Goods Receipt Note (GRN)', desc: 'Receive against PO with accepted / rejected / damaged partitions and atomic posting.', available: true },
      { name: 'Material Received Note (MRN)', desc: 'MRN and GRN share one receipt transaction - never a duplicate posting.', available: true },
      { name: 'Quality Inspection', desc: 'Inspection partitions recorded against a posted GRN without re-posting stock.', available: true },
      { name: 'DMR Register', desc: 'Daily material receipt register including the imported historical workbook, kept separate from live stock.', available: true },
      { name: 'Stock Transfer', desc: 'Multi-line dispatch / receipt with in-transit balances and gate pass printing.', available: true },
      { name: 'Stock Adjustment', desc: 'Correct quantities with a reason; posted through the central stock engine.', available: true },
      { name: 'Physical Stock Verification', desc: 'Snapshot count, variance review, checker approval, variance posting.', available: true },
      { name: 'Scrap Management', desc: 'Move damaged / lost / scrap material between stock buckets with a ledger trail.', available: true },
      { name: 'Stock Ledger', desc: 'Immutable posting history with filters and reconciliation.', available: true },
    ],
  },
  {
    title: 'Platform', items: [
      { name: 'Approval Workflows', desc: 'Configurable sequential approval chains per document type.', available: true },
      { name: 'Document Numbering', desc: 'Configurable prefixes and widths with atomic allocation.', available: true },
      { name: 'OCR Document Processing', desc: 'Local Tesseract OCR with human verification; never posts stock.', available: true },
      { name: 'Reports & Analytics', desc: 'Purchase, DMR, valuation, supplier, project, contractor and GST/freight registers.', available: true },
      { name: 'Audit Trail', desc: 'Append-only audit records for sensitive operations.', available: true },
      { name: 'Multi-company SaaS administration', desc: 'Company provisioning, plans, module entitlements and support.', available: true },
    ],
  },
];

export default async function FeaturesPage() {
  const content = await getSiteContent();
  const brandName = content['brand.name'] || 'Stock Inventory ERP';

  return (
    <PublicShell brandName={brandName} brandTagline={content['brand.tagline'] || 'Stock Inventory & Procurement ERP'}>
      <div className="w-full px-5 pt-16 sm:px-8 lg:px-12 lg:pt-20 xl:px-16">
        <header className="max-w-3xl">
          <span className="inline-flex rounded-full border border-blue-400/30 bg-blue-500/10 px-4 py-1.5 text-sm font-medium text-blue-300">
            Platform capabilities
          </span>
          <h1 className="mt-5 text-4xl font-semibold tracking-tight text-white sm:text-5xl">Features</h1>
          <p className="mt-5 text-base leading-relaxed text-slate-300/85 lg:text-lg">
            Everything below is implemented unless marked otherwise. Planned capabilities are never presented as available.
          </p>
        </header>

        <div className="mt-16 space-y-16 pb-20 lg:mt-20 lg:space-y-20">
          {GROUPS.map((group) => {
            const meta = GROUP_ICONS[group.title] ?? { icon: FiBox, tint: 'bg-blue-500/15 text-blue-300' };
            const Icon = meta.icon;
            return (
              <section key={group.title}>
                <div className="flex flex-wrap items-center gap-4">
                  <span className={`flex h-12 w-12 items-center justify-center rounded-xl ring-1 ring-white/10 ${meta.tint}`}>
                    <Icon className="h-5 w-5" />
                  </span>
                  <h2 className="text-2xl font-semibold text-white sm:text-3xl">{group.title}</h2>
                  <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-sm text-slate-400">
                    {group.items.length} modules
                  </span>
                </div>
                <div className="mt-7 grid w-full gap-5 md:grid-cols-2 xl:grid-cols-3">
                  {group.items.map((item) => (
                    <div key={item.name} className="rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.05] to-white/[0.02] p-6 transition-all hover:-translate-y-0.5 hover:border-blue-400/40">
                      <div className="flex items-start justify-between gap-3">
                        <h3 className="text-lg font-medium text-white">{item.name}</h3>
                        <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${item.available ? 'bg-emerald-500/15 text-emerald-300' : 'bg-white/10 text-slate-400'}`}>
                          {item.available ? 'Available' : 'Planned'}
                        </span>
                      </div>
                      {item.desc && <p className="mt-2.5 text-base leading-relaxed text-slate-400">{item.desc}</p>}
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>

        <div className="pb-20">
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-6 py-5 text-base text-slate-400">
            <FiCheckCircle className="h-5 w-5 shrink-0 text-emerald-400" />
            Every module listed as Available is wired end-to-end - UI, API and database - and is not a coming-soon placeholder.
          </div>
        </div>
      </div>
      <PublicCta />
    </PublicShell>
  );
}

export const dynamic='force-dynamic'
