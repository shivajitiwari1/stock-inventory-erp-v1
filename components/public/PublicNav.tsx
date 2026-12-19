'use client';

import { useState } from 'react';
import Link from 'next/link';
import { FiMenu, FiX } from 'react-icons/fi';

const NAV = [
  { href: '/features', label: 'Features' },
  { href: '/industries', label: 'Industries' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/support', label: 'Support' },
];

/** Public navigation - Enterprise Light design. */
export default function PublicNav({ brandName }: { brandName: string }) {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-4 px-4 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2" aria-label={`${brandName} home`}>
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2563EB] font-bold text-white">M</span>
          <span className="text-sm font-bold tracking-wide text-[#0F172A]">{brandName.toUpperCase()}</span>
        </Link>

        <nav className="ml-6 hidden items-center gap-1 lg:flex" aria-label="Main navigation">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href}
              className="rounded-lg px-3 py-2 text-sm text-slate-600 transition-colors hover:bg-slate-50 hover:text-[#2563EB]">
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto hidden items-center gap-2 md:flex">
          <Link href="/login" className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:border-[#2563EB] hover:text-[#2563EB]">
            Company Login
          </Link>
          <Link href="/register" className="rounded-lg bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700">
            Register Company
          </Link>
        </div>

        <button onClick={() => setOpen(!open)} className="ml-auto rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden" aria-label="Toggle menu" aria-expanded={open}>
          {open ? <FiX className="h-5 w-5" /> : <FiMenu className="h-5 w-5" />}
        </button>
      </div>

      {open && (
        <div className="border-t border-slate-200 bg-white px-4 py-3 lg:hidden">
          <nav className="space-y-1" aria-label="Mobile navigation">
            {NAV.map((item) => (
              <Link key={item.href} href={item.href} onClick={() => setOpen(false)}
                className="block rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
                {item.label}
              </Link>
            ))}
            <div className="mt-2 space-y-2 border-t border-slate-200 pt-2">
              <Link href="/login" onClick={() => setOpen(false)} className="block rounded-lg border border-slate-300 px-3 py-2 text-center text-sm font-semibold text-slate-700">Company Login</Link>
              <Link href="/register" onClick={() => setOpen(false)} className="block rounded-lg bg-[#2563EB] px-3 py-2 text-center text-sm font-semibold text-white">Register Company</Link>
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
