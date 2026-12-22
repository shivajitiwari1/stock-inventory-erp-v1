'use client';

import { FiBriefcase } from 'react-icons/fi';
import { useProject } from './ProjectContext';

/** Global project selector shown in the company workspace header. */
export default function ProjectSelector({ className = '' }: { className?: string }) {
  const { projects, selectedProjectId, setSelectedProjectId, loading } = useProject();

  return (
    <label className={`flex items-center gap-2 text-xs text-gray-500 dark:text-slate-400 ${className}`}>
      <FiBriefcase className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span className="hidden font-medium sm:inline">Project</span>
      <select
        value={selectedProjectId}
        onChange={(e) => setSelectedProjectId(e.target.value)}
        disabled={loading}
        aria-label="Working project"
        title="Working project - filters dashboards and reports. Transaction forms still require an explicit project."
        className="max-w-56 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 dark:border-white/10 dark:bg-[#0c1627] dark:text-slate-200"
      >
        <option value="">All Authorized Projects</option>
        <option value="central">Central / General Stock</option>
        {projects.map((p) => (
          <option key={p.id} value={p.id}>{p.name}{p.code ? ` (${p.code})` : ''}</option>
        ))}
      </select>
    </label>
  );
}
