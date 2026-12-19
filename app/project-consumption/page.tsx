import RegisterReport from '@/components/RegisterReport';

export default function ProjectConsumptionPage() {
  return (
    <RegisterReport
      kind="project"
      title="Project Consumption"
      subtitle="Material issued and consumed grouped by recorded project / purpose"
      columns={[
        { key: 'project', label: 'Project / purpose' },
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
