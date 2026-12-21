'use client';
import PageLoader, { PageLoadError, useInitialPageLoading } from '@/components/PageLoader';

import { useCallback, useEffect, useState } from 'react';
import { FiHash, FiEdit2, FiCheck, FiX } from 'react-icons/fi';
import { useAuth } from '@/components/AuthContext';

interface Sequence {
  id: string;
  docType: string;
  fiscalYear: string;
  prefix: string;
  nextNumber: number;
  width: number;
  updatedAt: string;
}

export default function SequencesPage() {
  const { canDo } = useAuth();
  const [rows, setRows] = useState<Sequence[]>([]);
  const [loading, setLoading] = useState(true);
  const initialLoading = useInitialPageLoading(loading);
  const [pageLoadError, setPageLoadError] = useState(false);
  const [editingId, setEditingId] = useState('');
  const [editPrefix, setEditPrefix] = useState('');
  const [editWidth, setEditWidth] = useState('5');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  const fetchRows = useCallback(async () => {
    setLoading(true);
    setPageLoadError(false);
    try {
      const res = await fetch('/api/admin/sequences');
      if (!res.ok) throw new Error('Unable to load page data');
      const data = await res.json();
      setRows(Array.isArray(data) ? data : []);
    } catch { setPageLoadError(true); } finally { setLoading(false);
    }
  }, []);

  useEffect(() => { fetchRows(); }, [fetchRows]);

  const startEdit = (s: Sequence) => {
    setEditingId(s.id);
    setEditPrefix(s.prefix);
    setEditWidth(String(s.width));
  };

  const save = async (id: string) => {
    setSaving(true);
    setMessage('');
    try {
      const res = await fetch(`/api/admin/sequences/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefix: editPrefix, width: Number(editWidth) }),
      });
      const data = await res.json();
      if (!res.ok) setMessage(data.error ?? 'Update failed');
      else { setMessage('Sequence updated'); setEditingId(''); }
      fetchRows();
    } finally {
      setSaving(false);
    }
  };

  const previewFor = (s: Sequence) =>
    `${editingId === s.id ? editPrefix : s.prefix}${String(s.nextNumber).padStart(editingId === s.id ? Number(editWidth) || 1 : s.width, '0')}`;

  if (initialLoading) return <PageLoader />;
  if (pageLoadError) return <PageLoadError />;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-gray-800 dark:text-slate-100 flex items-center gap-2"><FiHash /> Document Numbering</h1>
        <p className="text-sm text-gray-500 dark:text-slate-400">
          Sequence configuration per document type. Numbers are never reused or edited - only prefix and padding.
        </p>
      </div>

      {message && <p className="text-sm text-gray-600 dark:text-slate-300">{message}</p>}

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-slate-700/60 text-left text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Doc Type</th>
                <th className="px-4 py-2.5">Fiscal Year</th>
                <th className="px-4 py-2.5">Prefix</th>
                <th className="px-4 py-2.5">Width</th>
                <th className="px-4 py-2.5">Next No</th>
                <th className="px-4 py-2.5">Preview</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
              {loading ? <tr><td colSpan={7} className="px-4 py-10 text-center text-gray-400">Loading…</td></tr>
                : rows.length === 0 ? <tr><td colSpan={7} className="px-4 py-10 text-center text-gray-400">No sequences yet - they are created automatically when the first document of a type is generated.</td></tr>
                : rows.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-2.5 font-medium text-gray-800 dark:text-slate-200">{s.docType}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{s.fiscalYear}</td>
                    <td className="px-4 py-2.5">
                      {editingId === s.id ? (
                        <input value={editPrefix} onChange={(e) => setEditPrefix(e.target.value.toUpperCase())} maxLength={10}
                          className="w-28 px-2 py-1 text-sm border border-gray-300 dark:border-slate-600 rounded bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100" />
                      ) : <span className="font-mono text-gray-700 dark:text-slate-300">{s.prefix || '—'}</span>}
                    </td>
                    <td className="px-4 py-2.5">
                      {editingId === s.id ? (
                        <input type="number" min={1} max={10} value={editWidth} onChange={(e) => setEditWidth(e.target.value)}
                          className="w-16 px-2 py-1 text-sm border border-gray-300 dark:border-slate-600 rounded bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100" />
                      ) : <span className="text-gray-700 dark:text-slate-300">{s.width}</span>}
                    </td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{s.nextNumber}</td>
                    <td className="px-4 py-2.5 font-mono text-gray-700 dark:text-slate-300">{previewFor(s)}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex justify-end gap-2">
                        {editingId === s.id ? (
                          <>
                            <button onClick={() => save(s.id)} disabled={saving} className="p-1.5 text-green-600 hover:bg-green-50 dark:hover:bg-slate-700 rounded-lg disabled:opacity-50"><FiCheck /></button>
                            <button onClick={() => setEditingId('')} className="p-1.5 text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg"><FiX /></button>
                          </>
                        ) : canDo('settings', 'edit') && (
                          <button onClick={() => startEdit(s)} className="p-1.5 text-blue-600 hover:bg-blue-50 dark:hover:bg-slate-700 rounded-lg"><FiEdit2 /></button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
