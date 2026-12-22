'use client';

import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext';

export interface ProjectOption { id: string; name: string; code?: string | null; status?: string | null }

interface ProjectContextValue {
  projects: ProjectOption[];
  loading: boolean;
  /** '' = all authorized projects, 'central' = general/central stock, otherwise a project id. */
  selectedProjectId: string;
  setSelectedProjectId: (id: string) => void;
  selectedProject: ProjectOption | null;
}

const STORAGE_KEY = 'erp.currentProject';
const ProjectCtx = createContext<ProjectContextValue | null>(null);

/**
 * Reusable company-workspace project context.
 * The selection is a filter context only - it never grants permission to create
 * a document without an explicit project, and it never mutates existing documents.
 * The server re-validates every project id used by an API.
 */
export function ProjectProvider({ children }: { children: React.ReactNode }) {
  const { user, isLoading: authLoading } = useAuth();
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [selectedProjectId, setSelected] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (authLoading) return;
    if (!user) { setLoading(false); return; }
    let cancelled = false;
    fetch('/api/projects/context', { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : { projects: [] }))
      .then((d) => {
        if (cancelled) return;
        const list: ProjectOption[] = Array.isArray(d) ? d : (d?.projects ?? []);
        setProjects(list);
        let saved = '';
        try { saved = localStorage.getItem(STORAGE_KEY) ?? ''; } catch { saved = ''; }
        const valid = saved === '' || saved === 'central' || list.some((p) => p.id === saved);
        setSelected(valid ? (saved || (list.length === 1 ? list[0].id : '')) : '');
      })
      .catch(() => { /* the selector simply stays empty */ })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [user, authLoading]);

  const setSelectedProjectId = (id: string) => {
    setSelected(id);
    try { localStorage.setItem(STORAGE_KEY, id); } catch { /* private mode */ }
  };

  const value = useMemo<ProjectContextValue>(() => ({
    projects, loading, selectedProjectId, setSelectedProjectId,
    selectedProject: projects.find((p) => p.id === selectedProjectId) ?? null,
  }), [projects, loading, selectedProjectId]);

  return <ProjectCtx.Provider value={value}>{children}</ProjectCtx.Provider>;
}

export function useProject(): ProjectContextValue {
  const ctx = useContext(ProjectCtx);
  if (!ctx) throw new Error('useProject must be used within a ProjectProvider');
  return ctx;
}
