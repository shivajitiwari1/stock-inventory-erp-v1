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
      ]}
      columns={['code', 'name', 'status']}
    />
  );
}
