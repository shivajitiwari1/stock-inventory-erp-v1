import RegisterReport from '@/components/RegisterReport';

export default function SupplierReportsPage() {
  return (
    <RegisterReport
      kind="supplier"
      title="Supplier Reports"
      subtitle="POs, receipts and invoice totals per supplier"
      columns={[
        { key: 'supplier', label: 'Supplier' },
        { key: 'status', label: 'Status' },
        { key: 'poCount', label: 'POs', align: 'right' },
        { key: 'grnCount', label: 'GRNs', align: 'right' },
        { key: 'invoiceTotal', label: 'Invoiced (₹)', align: 'right' },
      ]}
      totalColumns={[{ key: 'suppliers', label: 'Suppliers' }]}
    />
  );
}
