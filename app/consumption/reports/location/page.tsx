import CostReportPage from '@/components/CostReportPage';

export default function LocationConsumptionReportPage() {
  return (
    <CostReportPage
      type="location"
      title="Location-wise Consumption"
      subtitle="Material consumed (issued − returned) grouped by the work location recorded on stock issues"
      showDates
      columns={[
        { key: 'workLocationName', label: 'Work location' },
        { key: 'issueCount', label: 'Issues', align: 'right' },
        { key: 'issuedQty', label: 'Issued', align: 'right' },
        { key: 'returnedQty', label: 'Returned', align: 'right' },
        { key: 'consumedQty', label: 'Consumed', align: 'right' },
      ]}
      totalColumns={[
        { key: 'issueCount', label: 'Issues' },
        { key: 'issuedQty', label: 'Issued' },
        { key: 'consumedQty', label: 'Consumed' },
      ]}
    />
  );
}
