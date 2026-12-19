import RegisterReport from '@/components/RegisterReport';

export default function PurchaseReportsPage() {
  return (
    <RegisterReport
      kind="purchase"
      title="Purchase Reports"
      subtitle="Purchase order value and receipt progress per supplier"
      columns={[
        { key: 'supplierName', label: 'Supplier' },
        { key: 'poCount', label: 'POs', align: 'right' },
        { key: 'orderedQty', label: 'Ordered qty', align: 'right' },
        { key: 'receivedQty', label: 'Received qty', align: 'right' },
        { key: 'acceptedQty', label: 'Accepted qty', align: 'right' },
        { key: 'orderedValue', label: 'Ordered value (₹)', align: 'right' },
      ]}
      totalColumns={[
        { key: 'poCount', label: 'POs' },
        { key: 'orderedValue', label: 'Ordered value (₹)' },
      ]}
    />
  );
}
