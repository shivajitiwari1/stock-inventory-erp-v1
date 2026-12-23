import MasterCrud from '@/components/MasterCrud';

export default function DepartmentsPage() {
  return (
    <MasterCrud
      entity="departments"
      title="Departments"
      subtitle="Departments and cost centres used to classify material transactions"
      fields={[
        { key: 'code', label: 'Code', width: 'w-28' },
        { key: 'name', label: 'Department name' },
        { key: 'headName', label: 'Department head', optional: true },
        { key: 'description', label: 'Description', optional: true },
        { key: 'projectId', label: 'Applicable project (empty = all projects)', relation: 'masters/projects', optional: true },
      ]}
      columns={['code', 'name', 'headName', 'projectId', 'status']}
    />
  );
}
