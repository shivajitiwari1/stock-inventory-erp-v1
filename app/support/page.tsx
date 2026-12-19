import type { Metadata } from 'next';
import Link from 'next/link';
import { FiArrowRight, FiFileText } from 'react-icons/fi';
import PublicShell from '@/components/public/home/PublicShell';
import HomeFaq from '@/components/public/home/HomeFaq';
import { SupportTicketPanelDark } from '@/components/public/home/PublicFormsDark';
import { getSiteContent, parseFaqs } from '@/lib/siteContent';

export const metadata: Metadata = {
  title: 'Support - Stock Inventory ERP',
  description: 'Support tickets, frequently asked questions and documentation for the Stock Inventory ERP.',
  alternates: { canonical: '/support' },
};

const DOCS = [
  { href: '/legal/privacy', label: 'Privacy policy' },
  { href: '/legal/terms', label: 'Terms of service' },
  { href: '/legal/retention', label: 'Data retention policy' },
  { href: '/contact', label: 'Contact the team' },
];

export default async function SupportPage() {
  const content = await getSiteContent();
  const faqs = parseFaqs(content.faqs);
  const brandName = content['brand.name'] || 'Stock Inventory ERP';

  return (
    <PublicShell brandName={brandName} brandTagline={content['brand.tagline'] || 'Stock Inventory & Procurement ERP'}>
      <div className="w-full px-5 py-16 sm:px-8 lg:px-12 lg:py-20 xl:px-16">
        <header className="max-w-3xl">
          <span className="inline-flex rounded-full border border-blue-400/30 bg-blue-500/10 px-4 py-1.5 text-sm font-medium text-blue-300">
            Help &amp; support
          </span>
          <h1 className="mt-5 text-4xl font-semibold tracking-tight text-white sm:text-5xl lg:text-6xl">Support</h1>
          <p className="mt-5 text-base leading-relaxed text-slate-300/85 lg:text-lg">
            Search the FAQ, browse the documentation or raise a ticket. Registered company users see only their own tickets.
          </p>
        </header>

        <div className="mt-14 grid w-full grid-cols-1 gap-12 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14">
          <div className="min-w-0 space-y-12">
            <section>
              <h2 className="text-2xl font-semibold text-white sm:text-3xl">Frequently asked questions</h2>
              <div className="mt-5">
                {faqs.length === 0 ? (
                  <p className="rounded-2xl border border-white/10 bg-white/[0.03] px-6 py-5 text-base text-slate-400">FAQs are being prepared.</p>
                ) : (
                  <HomeFaq faqs={faqs} />
                )}
              </div>
            </section>

            <section>
              <h2 className="text-2xl font-semibold text-white sm:text-3xl">Documentation</h2>
              <ul className="mt-5 grid gap-3 sm:grid-cols-2">
                {DOCS.map((doc) => (
                  <li key={doc.href}>
                    <Link href={doc.href} className="group flex items-center gap-4 rounded-xl border border-white/10 bg-white/[0.03] px-5 py-4 text-base font-medium text-slate-200 transition-all hover:border-blue-400/40 hover:bg-white/[0.06] hover:text-white">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-500/15 text-blue-300">
                        <FiFileText className="h-5 w-5" />
                      </span>
                      {doc.label}
                      <FiArrowRight className="ml-auto h-4 w-4 shrink-0 text-slate-500 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-300" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          <div className="min-w-0">
            <SupportTicketPanelDark />
          </div>
        </div>
      </div>
    </PublicShell>
  );
}

export const dynamic='force-dynamic'
