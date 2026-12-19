import RegisterReport from '@/components/RegisterReport';

export default function DmrReportsPage() {
  return (
    <RegisterReport
      kind="dmr"
      title="DMR Reports"
      subtitle="Historical Daily Material Receipt register by vendor (read-only)"
      columns={[
        { key: 'vendor', label: 'Vendor (as recorded)' },
        { key: 'lineCount', label: 'Lines', align: 'right' },
        { key: 'mrns', label: 'MRNs', align: 'right' },
        { key: 'qty', label: 'Qty', align: 'right' },
        { key: 'billTotal', label: 'Bill amount (₹)', align: 'right' },
      ]}
      totalColumns={[
        { key: 'lineCount', label: 'Lines' },
        { key: 'mrns', label: 'MRNs' },
        { key: 'billTotal', label: 'Bill amount (₹)' },
      ]}
    />
  );
}
