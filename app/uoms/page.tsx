import MasterCrud from '@/components/MasterCrud';

export default function UomsPage() {
  return (
    <MasterCrud
      entity="uoms"
      title="Units & Measurements"
      subtitle="Units of measurement and conversion factors used across documents"
      fields={[
        { key: 'code', label: 'Code', width: 'w-24' },
        { key: 'name', label: 'Name' },
        { key: 'conversion', label: 'Conversion factor', type: 'number', width: 'w-32' },
      ]}
      columns={['code', 'name', 'conversion', 'status']}
    />
  );
}
