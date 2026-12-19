import RegisterReport from '@/components/RegisterReport';

export default function GstFreightReportsPage() {
  return (
    <RegisterReport
      kind="gst-freight"
      title="GST & Freight Reports"
      subtitle="Recorded historical tax and freight columns from the DMR register"
      columns={[
        { key: 'vendor', label: 'Vendor (as recorded)' },
        { key: 'lineCount', label: 'Lines', align: 'right' },
        { key: 'taxableAmount', label: 'Amount', align: 'right' },
        { key: 'gstAmount', label: 'GST %', align: 'right' },
        { key: 'cgstAmount', label: 'CGST', align: 'right' },
        { key: 'freightAmount', label: 'Freight', align: 'right' },
        { key: 'billAmount', label: 'Bill amount', align: 'right' },
      ]}
      totalColumns={[
        { key: 'taxableAmount', label: 'Amount' },
        { key: 'gstAmount', label: 'GST %' },
        { key: 'cgstAmount', label: 'CGST' },
        { key: 'freightAmount', label: 'Freight' },
        { key: 'billAmount', label: 'Bill amount' },
      ]}
    />
  );
}
