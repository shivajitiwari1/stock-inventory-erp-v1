import CostReportPage from '@/components/CostReportPage';

export default function ProjectCostSummaryReportPage() {
  return (
    <CostReportPage
      type="project-cost"
      title="Project Cost Summary"
      subtitle="Budget, commitments, receipts, consumption and payables per project - each column is a separate state"
      columns={[
        { key: 'projectName', label: 'Project' },
        { key: 'projectStatus', label: 'Status' },
        { key: 'budgetValue', label: 'Budget (₹)', align: 'right' },
        { key: 'committedValue', label: 'Committed (₹)', align: 'right' },
        { key: 'openCommitment', label: 'Open commitment (₹)', align: 'right' },
        { key: 'receivedValue', label: 'Received (₹)', align: 'right' },
        { key: 'consumedQty', label: 'Consumed qty', align: 'right' },
        { key: 'payableTotal', label: 'Payable (₹)', align: 'right' },
        { key: 'paidAmount', label: 'Paid (₹)', align: 'right' },
        { key: 'outstandingPayable', label: 'Outstanding (₹)', align: 'right' },
      ]}
      totalColumns={[
        { key: 'budgetValue', label: 'Budget' },
        { key: 'committedValue', label: 'Committed' },
        { key: 'receivedValue', label: 'Received' },
        { key: 'payableTotal', label: 'Payable' },
        { key: 'outstandingPayable', label: 'Outstanding' },
      ]}
    />
  );
}
