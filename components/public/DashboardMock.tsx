import {
  FiHome, FiPackage, FiFileText, FiBox, FiUsers, FiCheckCircle, FiBarChart,
} from 'react-icons/fi';

/**
 * Stylised ERP dashboard preview matching the reference design.
 * Dark navy card, MRN/GRN styling, product table, bar chart.
 * Synthetic sample data - not real customer data.
 */
export default function DashboardMock() {
  const kpis = [
    ['Materials', '124', 'text-blue-400'],
    ['Warehouses', '3', 'text-emerald-400'],
    ['Pending approvals', '7', 'text-purple-400'],
    ['Reconciled', '100%', 'text-teal-400'],
  ];
  const bars = [38, 55, 42, 68, 58, 82, 72, 92, 78, 62, 88, 96];
  const rows = [
    ['Cement OPC 53', 'BAG', '1,240', 'In stock'],
    ['TMT Steel 12mm', 'KG', '8,650', 'In stock'],
    ['Red Bricks', 'NOS', '12,000', 'In stock'],
    ['Safety Helmets', 'NOS', '6', 'Low stock'],
  ];
  return (
    <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0F172A] shadow-xl shadow-black/40">
      <div className="flex items-start gap-4 p-6 pt-4">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-white shrink-0">
          <FiHome className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-sm font-bold text-white">Dashboard</h2>
          <p className="text-[9px] text-slate-400">Material overview · sample data</p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-1.5 p-4 pt-2">
        {kpis.map(([label, value, color]) => (
          <div key={label} className="rounded-lg border border-white/10 bg-[#0F172A] p-2">
            <p className="truncate text-[8px] uppercase tracking-wide text-slate-500">{label}</p>
            <p className={`text-sm font-bold ${color}`}>{value}</p>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-1.5 pt-2 pb-1">
        <div className="rounded-lg border border-white/10 bg-[#0F172A] p-2.5">
          <p className="mb-1.5 text-[9px] font-semibold text-slate-500">Monthly material receipts</p>
          <div className="flex h-16 items-end gap-1" aria-hidden="true">
            {bars.map((h, i) => (
              <div key={i} className="flex-1 rounded-t bg-gradient-to-t from-blue-600 to-purple-500" style={{ height: `${h}%` }} />
            ))}
          </div>
        </div>
        <div className="overflow-hidden rounded-lg border border-white/10 bg-[#0F172A]">
          <table data-no-sort className="w-full text-[9px]">
            <thead className="bg-[#0F172A]/80 text-left uppercase text-slate-500">
              <tr><th className="px-2 py-1">Product</th><th className="px-2 py-1">Unit</th><th className="px-2 py-1 text-center">Qty</th><th className="px-2 py-1">Status</th></tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-slate-400">
              {rows.map((r) => (
                <tr key={r[0]}>
                  <td className="px-2 py-1 font-medium text-slate-200">{r[0]}</td>
                  <td className="px-2 py-1">{r[1]}</td>
                  <td className="px-2 py-1 text-center">{r[2]}</td>
                  <td className="px-2 py-1">
                    <span className={`rounded-full px-1.5 py-0.5 text-[8px] font-semibold ${r[3] === 'Low stock' ? 'bg-orange-500/10 text-orange-400' : 'bg-emerald-500/10 text-emerald-400'}`}>{r[3]}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
