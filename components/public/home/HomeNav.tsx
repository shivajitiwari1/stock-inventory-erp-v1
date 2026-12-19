'use client';

import { useState } from 'react';
import Link from 'next/link';
import { FiMenu, FiX, FiChevronDown, FiLayers } from 'react-icons/fi';

const NAV = [
  { href: '/features', label: 'Features' },
  { href: '/industries', label: 'Industries' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/support', label: 'Support' },
];

/** Dark public navigation shared by the home page and all header-linked public pages. */
export default function HomeNav({ brandName }: { brandName: string }) {
  const [open, setOpen] = useState(false);
  const upper = brandName.toUpperCase();
  const hasErp = upper.endsWith(' ERP');
  const mainPart = hasErp ? upper.slice(0, -4) : upper;
  const suffix = hasErp ? 'ERP' : '';

  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-[#070B18]/85 backdrop-blur-xl">
      <div className="flex h-20 w-full items-center gap-3 px-5 sm:px-8 lg:px-12 xl:px-16">
        <Link href="/" className="flex shrink-0 items-center gap-3" aria-label={`${brandName} home`}>
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-violet-600 text-white shadow-lg shadow-blue-600/30">
            <FiLayers className="h-5 w-5" />
          </span>
          <span className="text-base font-semibold tracking-wide sm:text-lg">
            <span className="bg-gradient-to-r from-blue-400 via-violet-400 to-fuchsia-400 bg-clip-text text-transparent">{mainPart}</span>
            {suffix && <span className="ml-1.5 text-emerald-300">{suffix}</span>}
          </span>
        </Link>

        <nav className="ml-8 hidden items-center gap-1 lg:flex" aria-label="Main navigation">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href}
              className="flex items-center gap-1.5 rounded-lg px-4 py-2.5 text-base font-medium text-slate-300 transition-colors hover:bg-white/5 hover:text-white">
              {item.label}
              <FiChevronDown className="h-4 w-4 text-slate-500" aria-hidden="true" />
            </Link>
          ))}
        </nav>

        <div className="ml-auto hidden items-center gap-3 lg:flex">
          <Link href="/login"
            className="rounded-lg border border-white/15 bg-white/5 px-5 py-2.5 text-base font-medium text-slate-100 transition-colors hover:border-white/30 hover:bg-white/10">
            Company Login
          </Link>
          <Link href="/register"
            className="btn-shine rounded-lg bg-gradient-to-r from-blue-500 to-violet-600 px-5 py-2.5 text-base font-medium text-white shadow-lg shadow-blue-600/25 transition-all hover:brightness-110">
            Register Company
          </Link>
        </div>

        <button onClick={() => setOpen(!open)}
          className="ml-auto rounded-lg p-2.5 text-slate-300 transition-colors hover:bg-white/10 lg:hidden"
          aria-label="Toggle menu" aria-expanded={open} aria-controls="home-mobile-menu">
          {open ? <FiX className="h-6 w-6" /> : <FiMenu className="h-6 w-6" />}
        </button>
      </div>

      {open && (
        <div id="home-mobile-menu" className="border-t border-white/10 bg-[#070B18] px-5 py-5 lg:hidden">
          <nav className="space-y-1.5" aria-label="Mobile navigation">
            {NAV.map((item) => (
              <Link key={item.href} href={item.href} onClick={() => setOpen(false)}
                className="flex items-center justify-between rounded-lg px-4 py-3 text-base font-medium text-slate-200 hover:bg-white/5">
                {item.label}
                <FiChevronDown className="h-4 w-4 text-slate-500" aria-hidden="true" />
              </Link>
            ))}
            <div className="mt-4 grid grid-cols-2 gap-3 border-t border-white/10 pt-4">
              <Link href="/login" onClick={() => setOpen(false)}
                className="rounded-lg border border-white/15 bg-white/5 px-3 py-3 text-center text-sm font-medium text-slate-100">
                Company Login
              </Link>
              <Link href="/register" onClick={() => setOpen(false)}
                className="btn-shine rounded-lg bg-gradient-to-r from-blue-500 to-violet-600 px-3 py-3 text-center text-sm font-medium text-white">
                Register Company
              </Link>
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
