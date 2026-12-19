import MasterCrud from '@/components/MasterCrud';

export default function ProjectsPage() {
  return (
    <MasterCrud
      entity="projects"
      title="Projects & Sites"
      subtitle="Projects and sites used for material receipts, issues and consumption"
      fields={[
        { key: 'code', label: 'Code', width: 'w-28' },
        { key: 'name', label: 'Project name' },
        { key: 'siteAddress', label: 'Site address' },
        { key: 'city', label: 'City', width: 'w-32' },
        { key: 'state', label: 'State', width: 'w-32' },
      ]}
      columns={['code', 'name', 'city', 'state', 'status']}
    />
  );
}
