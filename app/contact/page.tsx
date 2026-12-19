import type { Metadata } from 'next';
import Link from 'next/link';
import { FiMail, FiPhone, FiMapPin, FiArrowRight } from 'react-icons/fi';
import PublicShell from '@/components/public/home/PublicShell';
import { ContactFormDark } from '@/components/public/home/PublicFormsDark';
import { getSiteContent } from '@/lib/siteContent';

export const metadata: Metadata = {
  title: 'Contact Us - Stock Inventory ERP',
  description: 'Contact the Stock Inventory ERP team for sales, support or partnership enquiries.',
  alternates: { canonical: '/contact' },
};

export default async function ContactPage() {
  const content = await getSiteContent();
  const brandName = content['brand.name'] || 'Stock Inventory ERP';
  const email = content['brand.email'];
  const phone = content['brand.phone'];
  const address = content['brand.address'];

  return (
    <PublicShell brandName={brandName} brandTagline={content['brand.tagline'] || 'Stock Inventory & Procurement ERP'}>
      <div className="w-full px-5 py-16 sm:px-8 lg:px-12 lg:py-20 xl:px-16">
        <div className="grid w-full items-start gap-12 lg:grid-cols-[1fr_1.15fr] lg:gap-16">
          <div className="min-w-0 lg:pt-2">
            <span className="inline-flex rounded-full border border-blue-400/30 bg-blue-500/10 px-4 py-1.5 text-sm font-medium text-blue-300">
              Contact
            </span>
            <h1 className="mt-5 text-4xl font-semibold tracking-tight text-white sm:text-5xl">Contact Us</h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-300/85 lg:text-lg">
              Questions about plans, onboarding or a custom requirement? Send a message and the team will respond.
            </p>

            <div className="mt-9 space-y-4">
              {email && (
                <div className="flex items-center gap-4 rounded-xl border border-white/10 bg-white/[0.03] px-5 py-4">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-blue-500/15 text-blue-300">
                    <FiMail className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs uppercase tracking-wide text-slate-500">Email</p>
                    <p className="break-words text-base text-slate-100">{email}</p>
                  </div>
                </div>
              )}
              {phone && (
                <div className="flex items-center gap-4 rounded-xl border border-white/10 bg-white/[0.03] px-5 py-4">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-300">
                    <FiPhone className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs uppercase tracking-wide text-slate-500">Phone</p>
                    <p className="break-words text-base text-slate-100">{phone}</p>
                  </div>
                </div>
              )}
              {address && (
                <div className="flex items-center gap-4 rounded-xl border border-white/10 bg-white/[0.03] px-5 py-4">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-violet-500/15 text-violet-300">
                    <FiMapPin className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs uppercase tracking-wide text-slate-500">Address</p>
                    <p className="break-words text-base text-slate-100">{address}</p>
                  </div>
                </div>
              )}
            </div>

            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2">
              <Link href="/support" className="inline-flex items-center gap-2 text-base font-medium text-blue-300 hover:text-blue-200 hover:underline">
                Visit Support Center <FiArrowRight />
              </Link>
              <Link href="/demo" className="inline-flex items-center gap-2 text-base font-medium text-blue-300 hover:text-blue-200 hover:underline">
                Book a Demo <FiArrowRight />
              </Link>
            </div>
          </div>

          <div className="min-w-0 rounded-3xl border border-white/10 bg-gradient-to-b from-white/[0.06] to-white/[0.02] p-7 shadow-2xl shadow-black/40 sm:p-9">
            <h2 className="text-2xl font-semibold text-white">Send us a message</h2>
            <p className="mt-2 mb-7 text-base text-slate-400">We typically reply using the email address you provide.</p>
            <ContactFormDark />
          </div>
        </div>
      </div>
    </PublicShell>
  );
}

export const dynamic='force-dynamic'
