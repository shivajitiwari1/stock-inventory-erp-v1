'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { TENANT_MENU } from '@/lib/menu';

function titleForPath(pathname: string): string {
  const all = TENANT_MENU.flatMap((g) => g.items);
  const match = all.find((it) => it.href.split('?')[0] === pathname);
  if (match) return match.label;
  const seg = pathname.split('/').filter(Boolean).pop() || 'Dashboard';
  return seg.replace(/[-_]/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());
}

export default function Breadcrumbs() {
  const pathname = usePathname() || '/';
  const title = titleForPath(pathname);
  const parts = pathname.split('/').filter(Boolean);

  useEffect(() => { document.title = `${title} | Stock Inventory ERP`; }, [title]);

  const crumbs = ['Home', ...parts.map((p) => p.replace(/[-_]/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase()))];

  return (
    <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-gray-500 dark:text-slate-400 py-2">
      {crumbs.map((crumb, i) => {
        const href = i === 0 ? '/' : '/' + parts.slice(0, i).join('/');
        return (
          <span key={`${i}-${crumb}`} className="flex items-center gap-1.5">
            {i > 0 && <span className="text-gray-300 dark:text-slate-600">/</span>}
            {i < crumbs.length - 1 ? (
              <Link href={href} className="hover:text-blue-600 dark:hover:text-blue-400 truncate max-w-[220px]">{crumb}</Link>
            ) : (
              <span className="font-medium text-gray-800 dark:text-slate-100 truncate max-w-[320px]">{crumb}</span>
            )}
          </span>
        );
      })}
    </nav>
  );
}
