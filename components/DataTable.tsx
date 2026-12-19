import React, { useMemo, useState } from 'react';
import { titleize } from '@/lib/text';

export interface DataTableProps {
  columns: string[];
  rows: Record<string, unknown>[];
}

/** Simple read-only data table with sortable headers. */
export default function DataTable({ columns, rows }: DataTableProps) {
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const sorted = useMemo(() => {
    if (!rows || !sort) return rows ?? [];
    return [...rows].sort((a, b) => {
      const av = a[sort.key], bv = b[sort.key];
      const an = Number(av), bn = Number(bv);
      const numeric = av !== '' && bv !== '' && av != null && bv != null && Number.isFinite(an) && Number.isFinite(bn);
      const cmp = numeric ? an - bn : String(av ?? '').localeCompare(String(bv ?? ''), undefined, { numeric: true, sensitivity: 'base' });
      return cmp * sort.dir;
    });
  }, [rows, sort]);
  const toggle = (key: string) => setSort(prev => prev?.key === key ? { key, dir: prev.dir === 1 ? -1 : 1 } : { key, dir: 1 });
  if (!rows || rows.length === 0) {
    return <p className="text-sm text-gray-500 dark:text-slate-400">No records found.</p>;
  }
  return (
    <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-slate-700">
      <table className="w-full text-sm">
        <thead>
          <tr className="bg-gray-50 dark:bg-slate-800 text-gray-700 dark:text-slate-200">
            {columns.map((c) => (
              <th key={c} className="sortable px-4 py-2 text-left font-semibold whitespace-nowrap" onClick={() => toggle(c)} aria-sort={sort?.key === c ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
                {c}
                <span className="sort-ind" aria-hidden="true">{sort?.key === c ? (sort.dir === 1 ? '▲' : '▼') : '↕'}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row, i) => (
            <tr key={i} className="border-t border-gray-100 dark:border-slate-700">
              {columns.map((c) => (
                <td key={c} className="px-4 py-2 whitespace-nowrap">{titleize(row[c] ?? '—')}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
