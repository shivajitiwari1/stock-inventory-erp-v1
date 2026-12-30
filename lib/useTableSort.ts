import { useMemo, useState } from 'react';

export type SortDir = 'asc' | 'desc';

function normalize(value: unknown): string | number {
  if (value == null) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? value : '';
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (value instanceof Date) return value.getTime();
  const s = String(value).trim();
  if (s === '') return '';
  const n = Number(s.replace(/,/g, ''));
  if (Number.isFinite(n) && /^-?\d+(\.\d+)?$/.test(s.replace(/,/g, ''))) return n;
  const t = Date.parse(s);
  if (!Number.isNaN(t) && /\d{4}-\d{2}-\d{2}/.test(s)) return t;
  return s.toLowerCase();
}

export function sortRows<T>(rows: T[], key: string, dir: SortDir, getValue?: (row: T, key: string) => unknown): T[] {
  if (!key) return rows;
  const arr = [...rows];
  arr.sort((a, b) => {
    const av = normalize(getValue ? getValue(a, key) : (a as Record<string, unknown>)[key]);
    const bv = normalize(getValue ? getValue(b, key) : (b as Record<string, unknown>)[key]);
    let cmp = 0;
    if (typeof av === 'number' && typeof bv === 'number') cmp = av - bv;
    else cmp = String(av).localeCompare(String(bv), undefined, { numeric: true, sensitivity: 'base' });
    return dir === 'asc' ? cmp : -cmp;
  });
  return arr;
}

export function useTableSort<T>(rows: T[], defaultKey = '', defaultDir: SortDir = 'asc', getValue?: (row: T, key: string) => unknown) {
  const [sortKey, setSortKey] = useState(defaultKey);
  const [sortDir, setSortDir] = useState<SortDir>(defaultDir);

  const toggleSort = (key: string) => {
    if (!key) return;
    if (sortKey === key) setSortDir(d => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortKey(key); setSortDir('asc'); }
  };

  const sorted = useMemo(() => sortRows(rows, sortKey, sortDir, getValue), [rows, sortKey, sortDir, getValue]);

  const indicator = (key: string) => (sortKey === key ? (sortDir === 'asc' ? ' ▲' : ' ▼') : '');
  const ariaSort = (key: string): 'ascending' | 'descending' | 'none' => (sortKey === key ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none');

  return { sorted, sortKey, sortDir, setSortKey, setSortDir, toggleSort, indicator, ariaSort };
}
