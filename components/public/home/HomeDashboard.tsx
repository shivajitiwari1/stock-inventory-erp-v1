import {
  FiHome, FiShoppingCart, FiBox, FiPackage, FiCheckCircle, FiUsers,
  FiBarChart2, FiSettings, FiSearch, FiBell, FiTrendingUp,
} from 'react-icons/fi';

/**
 * Homepage ERP dashboard preview styled for the dark landing design.
 * All figures below are clearly-labelled synthetic sample data - not customer data.
 */
export default function HomeDashboard() {
  const nav = [
    { icon: FiHome, label: 'Dashboard', active: true },
    { icon: FiShoppingCart, label: 'Procurement' },
    { icon: FiBox, label: 'Inventory' },
    { icon: FiPackage, label: 'MRN / GRN' },
    { icon: FiCheckCircle, label: 'Approvals' },
    { icon: FiUsers, label: 'Suppliers' },
    { icon: FiBarChart2, label: 'Reports' },
    { icon: FiSettings, label: 'Settings' },
  ];

  const kpis = [
    { label: 'Stock Value', value: '₹1.24 Cr', tint: 'bg-blue-500/15 text-blue-300', icon: FiBox },
    { label: 'Open POs', value: '18', tint: 'bg-violet-500/15 text-violet-300', icon: FiShoppingCart },
    { label: 'Pending GRNs', value: '7', tint: 'bg-emerald-500/15 text-emerald-300', icon: FiPackage },
    { label: 'Approvals', value: '5', tint: 'bg-amber-500/15 text-amber-300', icon: FiCheckCircle },
  ];

  const bars = [42, 58, 47, 66, 55, 74, 63, 81, 70, 86, 76, 94];
  const months = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
  const rows = [
    ['MRN-2026-0142', 'UltraTech Cement', 'Posted', 'ok'],
    ['GRN-2026-0087', 'Steel Mart Suppliers', 'Posted', 'ok'],
    ['MRN-2026-0151', 'Apex Electricals', 'Pending', 'wait'],
  ];

  return (
    <div className="relative w-full">
      <div className="animate-glow-pulse pointer-events-none absolute -inset-5 rounded-[32px] bg-gradient-to-tr from-blue-600/30 via-violet-600/20 to-emerald-500/15 blur-2xl" aria-hidden="true" />
      <div className="relative w-full overflow-hidden rounded-2xl border border-white/15 bg-[#0A1024] shadow-2xl shadow-black/60">
        <div className="flex w-full">
          {/* Sidebar */}
          <aside className="hidden w-[150px] shrink-0 flex-col border-r border-white/10 bg-[#080D1C] px-3 py-4 sm:flex xl:w-[190px] xl:px-4 xl:py-5" aria-hidden="true">
            <div className="flex items-center gap-2 px-1.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-violet-600 text-xs font-semibold text-white">M</span>
              <span className="text-sm font-semibold tracking-wide text-slate-200 xl:text-base">STOCK ERP</span>
            </div>
            <ul className="mt-5 space-y-1.5">
              {nav.map(({ icon: Icon, label, active }) => (
                <li key={label}
                  className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium xl:py-2.5 xl:text-sm ${active ? 'bg-gradient-to-r from-blue-500/30 to-violet-500/20 text-white ring-1 ring-blue-400/30' : 'text-slate-400'}`}>
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{label}</span>
                </li>
              ))}
            </ul>
          </aside>

          {/* Main panel */}
          <div className="min-w-0 flex-1 p-4 sm:p-5 xl:p-6">
            <div className="flex items-center gap-2.5">
              <div>
                <p className="text-base font-semibold text-white xl:text-lg">Dashboard</p>
                <p className="text-[11px] text-slate-500 xl:text-xs">Sample preview · synthetic data</p>
              </div>
              <div className="ml-auto hidden items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-slate-500 md:flex">
                <FiSearch className="h-3.5 w-3.5 shrink-0" /> Search...
              </div>
              <span className="ml-auto flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-300 md:ml-0">
                <FiBell className="h-4 w-4" />
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-blue-500 text-xs font-medium text-white">A</span>
            </div>

            {/* KPI row */}
            <div className="mt-4 grid grid-cols-2 gap-3 2xl:grid-cols-4">
              {kpis.map(({ label, value, tint, icon: Icon }) => (
                <div key={label} className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3">
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${tint}`}>
                    <Icon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[11px] uppercase tracking-wide text-slate-500 xl:text-xs">{label}</p>
                    <p className="text-xl font-semibold leading-tight text-white xl:text-2xl">{value}</p>
                  </div>
                </div>
              ))}
            </div>

            {/* Chart */}
            <div className="mt-3 rounded-xl border border-white/10 bg-white/[0.03] p-4">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-slate-200 xl:text-base">Monthly material receipts</p>
                <span className="flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium text-emerald-300 xl:text-xs">
                  <FiTrendingUp className="h-3.5 w-3.5" /> +12%
                </span>
              </div>
              <div className="mt-4 flex h-24 items-end gap-1.5 xl:h-32" aria-hidden="true">
                {bars.map((h, i) => (
                  <div key={i} className="animate-bar flex-1 rounded-t bg-gradient-to-t from-blue-700 via-blue-500 to-violet-400" style={{ height: `${h}%`, animationDelay: `${120 + i * 55}ms` }} />
                ))}
              </div>
              <div className="mt-1.5 grid grid-cols-12 text-center text-[10px] text-slate-600 xl:text-[11px]" aria-hidden="true">
                {months.map((m, i) => <span key={i}>{m}</span>)}
              </div>
            </div>

            {/* Table */}
            <div className="mt-3 overflow-hidden rounded-xl border border-white/10 bg-white/[0.03]">
              <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
                <p className="text-sm font-semibold text-slate-200 xl:text-base">Recent material receipts</p>
                <span className="text-xs font-medium text-blue-300 xl:text-sm">View all</span>
              </div>
              <table className="w-full text-left text-xs xl:text-sm">
                <thead className="text-[11px] uppercase tracking-wide text-slate-500 xl:text-xs">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Receipt No</th>
                    <th className="hidden px-3 py-2.5 font-medium sm:table-cell">Supplier</th>
                    <th className="px-4 py-2.5 text-right font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {rows.map(([no, supplier, status, kind]) => (
                    <tr key={no} className="text-slate-300">
                      <td className="whitespace-nowrap px-4 py-2.5 font-medium text-slate-100">{no}</td>
                      <td className="hidden truncate px-3 py-2.5 text-slate-400 sm:table-cell">{supplier}</td>
                      <td className="px-4 py-2.5 text-right">
                        <span className={`inline-block rounded-full px-2.5 py-1 text-[11px] font-medium xl:text-xs ${kind === 'ok' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'}`}>{status}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
