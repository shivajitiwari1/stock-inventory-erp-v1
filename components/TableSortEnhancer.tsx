'use client';

import { useEffect } from 'react';

type SortValue = {
  empty: boolean;
  text: string;
  num?: number;
  date?: number;
};

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const SKIP_HEADERS = new Set(['', 'actions', 'action', '#', 'select', 'selection']);
const NUMERIC_RE = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/;
const ISO_DATE_RE = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/;
const DMY_DATE_RE = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})(?:,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?)?/i;

function parseNumber(text: string): number | undefined {
  let compact = text.replace(/[₹$€£,\s]/g, '');
  if (compact.endsWith('%')) compact = compact.slice(0, -1);
  if (!NUMERIC_RE.test(compact)) return undefined;
  const value = Number(compact);
  return Number.isFinite(value) ? value : undefined;
}

function parseDate(text: string): number | undefined {
  const iso = text.match(ISO_DATE_RE);
  if (iso) {
    return Date.UTC(+iso[1], +iso[2] - 1, +iso[3], +(iso[4] ?? 0), +(iso[5] ?? 0), +(iso[6] ?? 0));
  }
  const dmy = text.match(DMY_DATE_RE);
  if (dmy) {
    let year = +dmy[3];
    if (year < 100) year += 2000;
    let hour = +(dmy[4] ?? 0);
    const ampm = dmy[7]?.toLowerCase();
    if (ampm === 'pm' && hour < 12) hour += 12;
    if (ampm === 'am' && hour === 12) hour = 0;
    return Date.UTC(year, +dmy[2] - 1, +dmy[1], hour, +(dmy[5] ?? 0), +(dmy[6] ?? 0));
  }
  if (/[a-z]{3,}/i.test(text)) {
    const parsed = Date.parse(text);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return undefined;
}

function readCellValue(cell: HTMLTableCellElement): SortValue {
  let raw: string | null = cell.getAttribute('data-sort-value');
  if (raw == null) {
    const select = cell.querySelector('select');
    if (select) {
      raw = select.selectedOptions?.[0]?.textContent ?? select.value ?? '';
    } else {
      const input = cell.querySelector('input, textarea');
      if (input) {
        raw = (input as HTMLInputElement).value;
      } else {
        const clone = cell.cloneNode(true) as HTMLElement;
        clone.querySelectorAll('button, svg, [aria-hidden="true"]').forEach((el) => el.remove());
        raw = clone.textContent ?? '';
      }
    }
  }
  const text = (raw ?? '').replace(/\s+/g, ' ').trim();
  if (!text || /^[—–-]+$/.test(text) || /^n\/a$/i.test(text)) return { empty: true, text: '' };
  const num = parseNumber(text);
  if (num !== undefined) return { empty: false, text, num };
  const date = parseDate(text);
  if (date !== undefined) return { empty: false, text, date };
  return { empty: false, text };
}

function compareValues(a: SortValue, b: SortValue): number {
  if (a.empty && b.empty) return 0;
  if (a.empty) return 1;
  if (b.empty) return -1;
  if (a.num !== undefined && b.num !== undefined) return a.num - b.num;
  if (a.date !== undefined && b.date !== undefined) return a.date - b.date;
  if (a.num !== undefined && b.num === undefined) return -1;
  if (a.num === undefined && b.num !== undefined) return 1;
  if (a.date !== undefined && b.date === undefined) return -1;
  if (a.date === undefined && b.date !== undefined) return 1;
  return collator.compare(a.text, b.text);
}

function isSortableHeader(th: HTMLTableCellElement): boolean {
  if (th.colSpan > 1 || th.hasAttribute('data-no-sort')) return false;
  if (th.querySelector('input, button, select, textarea, a')) return false;
  const label = (th.textContent ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  return !SKIP_HEADERS.has(label);
}

function hasNativeSorter(table: HTMLTableElement): boolean {
  const head = table.tHead?.rows[0];
  if (!head) return false;
  return Array.from(head.cells).some(
    (cell) =>
      cell.classList.contains('sortable') ||
      cell.hasAttribute('aria-sort') ||
      cell.classList.contains('cursor-pointer') ||
      cell.querySelector('.sort-ind') !== null
  );
}

function paintHeaders(table: HTMLTableElement) {
  const head = table.tHead?.rows[0];
  if (!head) return;
  const activeCol = table.dataset.sortCol;
  const direction = table.dataset.sortDir === 'desc' ? 'desc' : 'asc';
  for (const cell of Array.from(head.cells)) {
    const th = cell as HTMLTableCellElement;
    if (!th.classList.contains('table-sort-th')) continue;
    if (activeCol !== undefined && th.dataset.sortCol === activeCol) {
      th.dataset.sortDir = direction;
      th.setAttribute('aria-sort', direction === 'asc' ? 'ascending' : 'descending');
    } else {
      delete th.dataset.sortDir;
      th.setAttribute('aria-sort', 'none');
    }
  }
}

function enhanceTable(table: HTMLTableElement) {
  if (table.dataset.tableSort === 'managed') {
    // headers may have been re-rendered by React; continue below to enhance any new cells
  } else {
    const head = table.tHead?.rows[0];
    if (!head) return;
    if (hasNativeSorter(table)) {
      table.dataset.tableSort = 'skip';
      return;
    }
    table.dataset.tableSort = 'managed';
  }
  const head = table.tHead?.rows[0];
  if (!head) return;
  let colIndex = 0;
  for (const cell of Array.from(head.cells)) {
    const th = cell as HTMLTableCellElement;
    const span = Math.max(1, th.colSpan || 1);
    const startCol = colIndex;
    colIndex += span;
    if (th.dataset.sortReady === '1') continue;
    th.dataset.sortReady = '1';
    if (!isSortableHeader(th)) continue;
    th.dataset.sortCol = String(startCol);
    th.classList.add('table-sort-th');
    th.tabIndex = 0;
  }
  paintHeaders(table);
}

function applySort(table: HTMLTableElement) {
  const col = table.dataset.sortCol;
  if (col === undefined) return;
  const tbody = table.tBodies[0];
  if (!tbody) return;
  const colIndex = Number(col);
  const direction = table.dataset.sortDir === 'desc' ? -1 : 1;
  const rows = Array.from(tbody.rows).filter((row) => row.parentElement === tbody);
  if (rows.length < 2) return;

  const sortable: { row: HTMLTableRowElement; value: SortValue }[] = [];
  const pinned: HTMLTableRowElement[] = [];
  for (const row of rows) {
    const cells = row.cells;
    if (
      cells.length <= colIndex ||
      Array.from(cells).some((cell) => cell.colSpan > 1)
    ) {
      pinned.push(row);
      continue;
    }
    sortable.push({ row, value: readCellValue(cells[colIndex] as HTMLTableCellElement) });
  }
  if (sortable.length < 2) return;

  sortable.sort((a, b) => compareValues(a.value, b.value) * direction);
  const desired = [...sortable.map((entry) => entry.row), ...pinned];
  if (desired.length === rows.length && desired.every((row, index) => row === rows[index])) return;

  const fragment = document.createDocumentFragment();
  for (const row of desired) fragment.appendChild(row);
  tbody.appendChild(fragment);
}

function toggleColumn(th: HTMLTableCellElement) {
  const table = th.closest('table') as HTMLTableElement | null;
  if (!table || table.dataset.tableSort !== 'managed' || th.dataset.sortCol === undefined) return;
  const col = th.dataset.sortCol;
  const same = table.dataset.sortCol === col;
  table.dataset.sortCol = col;
  table.dataset.sortDir = same && table.dataset.sortDir === 'asc' ? 'desc' : 'asc';
  paintHeaders(table);
  applySort(table);
}

/**
 * Progressive enhancement that makes every plain data table sortable by
 * clicking (or pressing Enter/Space on) its column headers. Tables that
 * already implement React sorting, decorative marketing tables, and print
 * documents opt out automatically or via `data-no-sort`.
 */
export default function TableSortEnhancer() {
  useEffect(() => {
    let scheduled = false;
    let raf = 0;
    let applying = false;

    const scan = () => {
      scheduled = false;
      if (applying) return;
      applying = true;
      try {
        const tables = document.querySelectorAll<HTMLTableElement>('table');
        for (const table of tables) {
          if (table.dataset.tableSort === 'skip') continue;
          if (table.hasAttribute('data-no-sort') || table.closest('[data-no-sort]')) {
            table.dataset.tableSort = 'skip';
            continue;
          }
          enhanceTable(table);
          if (table.dataset.tableSort === 'managed' && table.dataset.sortCol !== undefined) {
            applySort(table);
          }
        }
      } finally {
        applying = false;
      }
    };

    const schedule = () => {
      if (scheduled) return;
      scheduled = true;
      raf = window.requestAnimationFrame(scan);
    };

    const onClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const th = target.closest('th.table-sort-th');
      if (!(th instanceof HTMLTableCellElement)) return;
      if (target.closest('button, a, input, select, textarea')) return;
      toggleColumn(th);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const target = event.target;
      if (!(target instanceof HTMLTableCellElement)) return;
      if (!target.classList.contains('table-sort-th')) return;
      event.preventDefault();
      toggleColumn(target);
    };

    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKeyDown);
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    scan();

    return () => {
      document.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKeyDown);
      observer.disconnect();
      window.cancelAnimationFrame(raf);
    };
  }, []);

  return null;
}
