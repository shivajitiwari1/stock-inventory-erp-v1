import Link from 'next/link';
import { FiLayers } from 'react-icons/fi';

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
      { href: '/legal/refund', label: 'Refund Policy' },
      { href: '/legal/cookie', label: 'Cookie Policy' },
    ],
  },
];

/** Dark public footer shared by the home page and all footer-linked public pages. */
export default function HomeFooter({ brandName, brandTagline }: { brandName: string; brandTagline: string }) {
  const upper = brandName.toUpperCase();
  const hasErp = upper.endsWith(' ERP');
  const mainPart = hasErp ? upper.slice(0, -4) : upper;
  const suffix = hasErp ? 'ERP' : '';

  return (
    <footer className="relative border-t border-white/10 bg-[#060A15]">
      <div className="w-full px-5 py-16 sm:px-8 lg:px-12 xl:px-16">
        <div className="grid grid-cols-2 gap-x-8 gap-y-12 md:grid-cols-[1.5fr_repeat(4,1fr)]">
          <div className="col-span-2 md:col-span-1">
            <Link href="/" className="flex items-center gap-3" aria-label={`${brandName} home`}>
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-violet-600 text-white shadow-lg shadow-blue-600/25">
                <FiLayers className="h-5 w-5" />
              </span>
              <span className="text-base font-semibold tracking-wide sm:text-lg">
                <span className="bg-gradient-to-r from-blue-400 via-violet-400 to-fuchsia-400 bg-clip-text text-transparent">{mainPart}</span>
                {suffix && <span className="ml-1.5 text-emerald-300">{suffix}</span>}
              </span>
            </Link>
            <p className="mt-5 max-w-sm text-base leading-relaxed text-slate-400">{brandTagline}</p>
            <p className="mt-2 text-sm italic text-slate-500">Inventory and procurement, in one place.</p>
          </div>

          {COLUMNS.map((col) => (
            <div key={col.title}>
              <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300">{col.title}</h3>
              <ul className="mt-5 space-y-3">
                {col.links.map((l) => (
                  <li key={`${col.title}-${l.label}`}>
                    <Link href={l.href} className="text-base text-slate-400 transition-colors hover:text-blue-300">{l.label}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-14 flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-white/10 pt-6 text-sm text-slate-500">
          <span>© {new Date().getFullYear()} {brandName}. All rights reserved.</span>
          <span className="ml-auto">Legal content is draft pending owner and legal review.</span>
        </div>
      </div>
    </footer>
  );
}
