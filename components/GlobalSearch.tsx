'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { FiSearch, FiX } from 'react-icons/fi';

interface Item { id: string; label: string; sub?: string }
interface Group { label: string; href: string; items: Item[] }

/** Permission-aware global search in the workspace header. */
export default function GlobalSearch({ className = '' }: { className?: string }) {
  const [q, setQ] = useState('');
  const [groups, setGroups] = useState<Group[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);

  const onChange = (value: string) => {
    setQ(value);
    if (timer.current) clearTimeout(timer.current);
    if (value.trim().length < 2) { setGroups([]); setOpen(false); return; }
    timer.current = setTimeout(async () => {
      const current = ++seq.current;
      setBusy(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(value.trim())}`);
        const data = res.ok ? await res.json() : { groups: [] };
        if (current === seq.current) { setGroups(data.groups ?? []); setOpen(true); }
      } catch {
        if (current === seq.current) setGroups([]);
      } finally {
        if (current === seq.current) setBusy(false);
      }
    }, 300);
  };

  return (
    <div className={`relative ${className}`}>
      <div className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 dark:border-white/10 dark:bg-[#0c1627]">
        <FiSearch className="h-3.5 w-3.5 shrink-0 text-gray-400" aria-hidden="true" />
        <input
          value={q}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => { if (q.trim().length >= 2 && groups.length) setOpen(true); }}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder="Search products, PO, GRN, invoices…"
          aria-label="Global search"
          className="w-40 bg-transparent text-xs text-gray-700 outline-none placeholder:text-gray-400 dark:text-slate-200 sm:w-56"
        />
        {q && (
          <button type="button" onClick={() => { setQ(''); setGroups([]); setOpen(false); }} aria-label="Clear search" className="text-gray-400 hover:text-gray-600">
            <FiX className="h-3 w-3" />
          </button>
        )}
      </div>
      {open && (
        <div className="absolute right-0 z-50 mt-1 max-h-96 w-80 overflow-y-auto rounded-xl border border-gray-200 bg-white p-2 shadow-xl dark:border-slate-700 dark:bg-slate-800">
          {busy && <p className="px-2 py-3 text-xs text-gray-400">Searching…</p>}
          {!busy && groups.length === 0 && <p className="px-2 py-3 text-xs text-gray-400">No matches.</p>}
          {groups.map((g) => (
            <div key={g.label} className="mb-1">
              <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-gray-400">{g.label}</p>
              {g.items.map((it) => (
                <Link key={`${g.label}-${it.id}`} href={g.href} onClick={() => setOpen(false)}
                  className="block rounded-lg px-2 py-1.5 hover:bg-gray-100 dark:hover:bg-white/5">
                  <span className="block truncate text-xs font-medium text-gray-800 dark:text-slate-200">{it.label}</span>
                  {it.sub && <span className="block truncate text-[10px] text-gray-400">{it.sub}</span>}
                </Link>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
