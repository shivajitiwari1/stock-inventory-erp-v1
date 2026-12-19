'use client';

import { useState } from 'react';
import { FiChevronDown } from 'react-icons/fi';

export interface Faq { q: string; a: string }

/** Accessible FAQ accordion (single-open) - Enterprise Light design. */
export default function FaqAccordion({ faqs }: { faqs: Faq[] }) {
  const [open, setOpen] = useState<number | null>(0);
  if (!faqs.length) return null;

  return (
    <div className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
      {faqs.map((faq, idx) => {
        const isOpen = open === idx;
        return (
          <div key={faq.q}>
            <button onClick={() => setOpen(isOpen ? null : idx)} aria-expanded={isOpen}
              className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-slate-50">
              <span className="text-sm font-medium text-[#0F172A]">{faq.q}</span>
              <FiChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
            </button>
            {isOpen && <p className="animate-fade-in px-4 pb-4 text-sm text-slate-500">{faq.a}</p>}
          </div>
        );
      })}
    </div>
  );
}
