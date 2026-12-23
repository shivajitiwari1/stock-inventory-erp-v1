import Link from 'next/link';

const REPORTS = [
  { href: '/consumption/reports/department', title: 'Department-wise Consumption', description: 'Material issued and consumed grouped by department, with a date range.' },
  { href: '/consumption/reports/location', title: 'Location-wise Consumption', description: 'Material issued and consumed grouped by work location, with a date range.' },
  { href: '/consumption/reports/cost-centre', title: 'Cost Centre Budget vs Actual', description: 'Budget against committed, received and consumed per cost centre.' },
  { href: '/consumption/reports/project-cost', title: 'Project Cost Summary', description: 'Budget, commitments, receipts, consumption and payables per project.' },
];

export default function ConsumptionReportsIndexPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="erp-page-title">Inventory &amp; Project Reports</h1>
        <p className="text-sm text-gray-500 dark:text-slate-400">
          Every figure comes from posted transaction data - committed, received, consumed and payable are kept as separate states.
        </p>
      </div>
      <div className="grid sm:grid-cols-2 gap-3">
        {REPORTS.map((r) => (
          <Link key={r.href} href={r.href} className="block bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4 hover:border-blue-400">
            <p className="font-semibold text-gray-800 dark:text-slate-100">{r.title}</p>
            <p className="text-sm text-gray-500 dark:text-slate-400 mt-1">{r.description}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
