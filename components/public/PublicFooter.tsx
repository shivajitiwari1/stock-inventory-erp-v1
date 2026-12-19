import Link from 'next/link';

const COLUMNS: { title: string; links: { href: string; label: string }[] }[] = [
  {
    title: 'Product',
    links: [
      { href: '/features', label: 'Features' },
      { href: '/industries', label: 'Industries' },
      { href: '/pricing', label: 'Pricing' },
      { href: '/demo', label: 'Book a Demo' },
    ],
  },
  {
    title: 'Company',
    links: [
      { href: '/about', label: 'About Us' },
      { href: '/contact', label: 'Contact Us' },
      { href: '/register', label: 'Register Company' },
      { href: '/login', label: 'Company Login' },
    ],
  },
  {
    title: 'Support',
    links: [
      { href: '/support', label: 'Support Center' },
      { href: '/support', label: 'FAQs' },
      { href: '/contact', label: 'Raise a Query' },
      { href: '/demo', label: 'Request a Demo' },
    ],
  },
  {
    title: 'Legal',
    links: [
      { href: '/legal/privacy', label: 'Privacy Policy' },
      { href: '/legal/terms', label: 'Terms of Service' },
      { href: '/legal/subscription', label: 'Subscription Terms' },
      { href: '/legal/refund', label: 'Cancellation & Refund' },
      { href: '/legal/retention', label: 'Data Retention' },
      { href: '/legal/cookie', label: 'Cookie Policy' },
    ],
  },
];

export default function PublicFooter({ brandName, brandTagline }: { brandName: string; brandTagline: string }) {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid gap-10 md:grid-cols-[1.6fr_repeat(4,1fr)]">
          <div>
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2563EB] font-bold text-white">M</span>
              <span className="text-sm font-bold tracking-wide text-[#0F172A]">{brandName.toUpperCase()}</span>
            </div>
            <p className="mt-3 max-w-xs text-xs leading-relaxed text-slate-500">{brandTagline}</p>
            <p className="mt-3 text-[11px] italic text-slate-400">Inventory and procurement, in one place.</p>
          </div>
          {COLUMNS.map((col) => (
            <div key={col.title}>
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{col.title}</h3>
              <ul className="mt-3 space-y-2">
                {col.links.map((l) => (
                  <li key={`${col.title}-${l.label}`}>
                    <Link href={l.href} className="text-xs text-slate-500 transition-colors hover:text-[#2563EB]">{l.label}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-10 flex flex-wrap items-center gap-3 border-t border-slate-200 pt-5 text-[11px] text-slate-400">
          <span>© {new Date().getFullYear()} {brandName}. All rights reserved.</span>
          <span className="ml-auto">Legal content is draft pending owner and legal review.</span>
        </div>
      </div>
    </footer>
  );
}
