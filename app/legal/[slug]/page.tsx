import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { FiAlertTriangle, FiFileText } from 'react-icons/fi';
import PublicShell from '@/components/public/home/PublicShell';
import { getSiteContent } from '@/lib/siteContent';

const LEGAL_PAGES: Record<string, { key: string; title: string }> = {
  privacy: { key: 'legal.privacy', title: 'Privacy Policy' },
  terms: { key: 'legal.terms', title: 'Terms of Service' },
  subscription: { key: 'legal.subscription', title: 'Subscription Terms' },
  refund: { key: 'legal.refund', title: 'Cancellation and Refund Policy' },
  retention: { key: 'legal.retention', title: 'Data Retention Policy' },
  cookie: { key: 'legal.cookie', title: 'Cookie Policy' },
};

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const page = LEGAL_PAGES[slug];
  return {
    title: `${page?.title ?? 'Legal'} - Stock Inventory ERP`,
    description: `${page?.title ?? 'Legal'} for the Stock Inventory ERP platform.`,
    alternates: { canonical: `/legal/${slug}` },
  };
}

export default async function LegalPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = LEGAL_PAGES[slug];
  if (!page) notFound();
  const content = await getSiteContent();
  const brandName = content['brand.name'] || 'Stock Inventory ERP';
  const text = content[page.key] || 'This page has not been configured yet.';
  const isDraft = /^\s*DRAFT/i.test(text);

  return (
    <PublicShell brandName={brandName} brandTagline={content['brand.tagline'] || 'Stock Inventory & Procurement ERP'}>
      <div className="w-full px-5 py-16 sm:px-8 lg:px-12 lg:py-20 xl:px-16">
        <div className="grid w-full grid-cols-1 gap-10 lg:grid-cols-[270px_minmax(0,1fr)] lg:gap-14">
          {/* Legal navigation */}
          <aside>
            <p className="px-4 text-sm font-semibold uppercase tracking-wider text-slate-400">Legal documents</p>
            <nav className="mt-4 space-y-1.5" aria-label="Legal documents">
              {Object.entries(LEGAL_PAGES).map(([key, item]) => {
                const active = key === slug;
                return (
                  <Link key={key} href={`/legal/${key}`}
                    className={`flex items-center gap-3 rounded-xl px-4 py-3 text-base transition-colors ${active
                      ? 'bg-gradient-to-r from-blue-500/25 to-violet-500/15 text-white ring-1 ring-blue-400/30'
                      : 'text-slate-400 hover:bg-white/[0.04] hover:text-white'}`}>
                    <FiFileText className={`h-4 w-4 shrink-0 ${active ? 'text-blue-300' : 'text-slate-500'}`} />
                    {item.title}
                  </Link>
                );
              })}
            </nav>
          </aside>

          {/* Document */}
          <article className="min-w-0">
            <span className="inline-flex rounded-full border border-blue-400/30 bg-blue-500/10 px-4 py-1.5 text-sm font-medium text-blue-300">
              Legal
            </span>
            <h1 className="mt-5 text-4xl font-semibold tracking-tight text-white sm:text-5xl">{page.title}</h1>

            {isDraft && (
              <div className="mt-6 flex items-start gap-3 rounded-2xl border border-amber-400/30 bg-amber-500/10 px-5 py-4 text-sm leading-relaxed text-amber-200 sm:text-base">
                <FiAlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
                <span>This legal content is a draft and must be completed and reviewed by the owner and qualified legal counsel before public launch.</span>
              </div>
            )}

            <div className="mt-7 rounded-3xl border border-white/10 bg-white/[0.03] p-6 sm:p-9 lg:p-10">
              <div className="whitespace-pre-line text-base leading-relaxed text-slate-300 lg:text-lg lg:leading-8">{text}</div>
            </div>

            <p className="mt-6 text-sm leading-relaxed text-slate-500">
              Legal content is draft pending owner and legal review. For questions, use the <Link href="/contact" className="text-blue-300 hover:underline">contact page</Link>.
            </p>
          </article>
        </div>
      </div>
    </PublicShell>
  );
}

export const dynamic='force-dynamic'
