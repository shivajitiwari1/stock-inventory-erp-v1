import MasterCrud from '@/components/MasterCrud';

export default function CompaniesPage() {
  return (
    <MasterCrud
      entity="branches"
      title="Companies & Branches"
      subtitle="Branches of the current company. Company-level settings live under Administration → Company Management."
      fields={[
        { key: 'code', label: 'Branch code', width: 'w-28' },
        { key: 'name', label: 'Branch name' },
        { key: 'city', label: 'City', width: 'w-32' },
        { key: 'gstin', label: 'GSTIN', width: 'w-40' },
      ]}
      columns={['code', 'name', 'city', 'gstin', 'status']}
    />
  );
}
