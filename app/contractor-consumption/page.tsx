import RegisterReport from '@/components/RegisterReport';

export default function ContractorConsumptionPage() {
  return (
    <RegisterReport
      kind="contractor"
      title="Contractor Consumption"
      subtitle="Issued vs returned material per contractor"
      columns={[
        { key: 'contractor', label: 'Contractor' },
        { key: 'issueCount', label: 'Issues', align: 'right' },
        { key: 'issuedQty', label: 'Issued', align: 'right' },
        { key: 'returnedQty', label: 'Returned', align: 'right' },
        { key: 'consumedQty', label: 'Consumed', align: 'right' },
      ]}
      totalColumns={[
        { key: 'issueCount', label: 'Issues' },
        { key: 'consumedQty', label: 'Consumed' },
      ]}
    />
  );
}
