import CostReportPage from '@/components/CostReportPage';

export default function DepartmentConsumptionReportPage() {
  return (
    <CostReportPage
      type="department"
      title="Department-wise Consumption"
      subtitle="Material consumed (issued − returned) grouped by the department recorded on stock issues"
      showDates
      columns={[
        { key: 'departmentName', label: 'Department' },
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
