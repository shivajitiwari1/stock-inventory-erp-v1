'use client';

import { useState } from 'react';
import { FiChevronDown } from 'react-icons/fi';

export interface HomeFaqItem { q: string; a: string }

/** Dark FAQ accordion (single-open). Questions come from site content. */
export default function HomeFaq({ faqs }: { faqs: HomeFaqItem[] }) {
  const [open, setOpen] = useState<number | null>(0);
  if (!faqs.length) return null;

  return (
    <div className="divide-y divide-white/10 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
      {faqs.map((faq, idx) => {
        const isOpen = open === idx;
        return (
          <div key={faq.q}>
            <button onClick={() => setOpen(isOpen ? null : idx)} aria-expanded={isOpen}
              className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left transition-colors hover:bg-white/[0.04]">
              <span className="text-base font-medium text-slate-100 lg:text-lg">{faq.q}</span>
              <FiChevronDown className={`h-5 w-5 shrink-0 text-slate-400 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
            </button>
            {isOpen && <p className="animate-fade-in px-6 pb-5 text-base leading-relaxed text-slate-400">{faq.a}</p>}
          </div>
        );
      })}
    </div>
  );
}
