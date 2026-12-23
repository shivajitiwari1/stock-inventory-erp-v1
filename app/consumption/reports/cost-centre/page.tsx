import CostReportPage from '@/components/CostReportPage';

export default function CostCentreBudgetReportPage() {
  return (
    <CostReportPage
      type="cost-centre"
      title="Cost Centre Budget vs Actual"
      subtitle="Master budget against committed, received and consumed amounts per cost centre"
      columns={[
        { key: 'costCentreName', label: 'Cost centre' },
        { key: 'projectName', label: 'Project' },
        { key: 'budgetAmount', label: 'Budget (₹)', align: 'right' },
        { key: 'committedValue', label: 'Committed (₹)', align: 'right' },
        { key: 'receivedValue', label: 'Received (₹)', align: 'right' },
        { key: 'consumedQty', label: 'Consumed qty', align: 'right' },
        { key: 'variance', label: 'Budget − Received (₹)', align: 'right' },
        { key: 'utilizationPercent', label: 'Used %', align: 'right' },
      ]}
      totalColumns={[
        { key: 'budgetAmount', label: 'Budget' },
        { key: 'committedValue', label: 'Committed' },
        { key: 'receivedValue', label: 'Received' },
        { key: 'variance', label: 'Variance' },
      ]}
    />
  );
}
