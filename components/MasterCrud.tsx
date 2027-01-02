'use client';
import PageLoader, { useInitialPageLoading } from '@/components/PageLoader';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { FiArchive, FiCheck, FiEdit2, FiLayers, FiPlus, FiSearch, FiX } from 'react-icons/fi';
import { useAuth } from '@/components/AuthContext';
import { titleize } from '@/lib/text';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/form';

export interface MasterField {
  key: string;
  label: string;
  type?: 'text' | 'number' | 'select' | 'date';
  placeholder?: string;
  width?: string;
  optional?: boolean;
  /** Master entity (e.g. 'categories') whose rows populate this select. */
  relation?: string;
  options?: { value: string; label: string }[];
}

interface Props {
  entity: string;
  title: string;
  subtitle?: string;
  fields: MasterField[];
  columns: string[];
}

const humanize = (key: string) => key.replace(/Id$/, '').replace(/_+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/\b(cgst|sgst|igst|gst)\b/gi, (w) => w.toUpperCase()).replace(/\bPercent$/, '%').replace(/^./, (c) => c.toUpperCase());

export default function MasterCrud({ entity, title, subtitle, fields, columns }: Props) {
  const { canDo } = useAuth();
  const canEdit = canDo('settings', 'edit');

  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [form, setForm] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const initialLoading = useInitialPageLoading(loading);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValues, setEditValues] = useState<Record<string, string>>({});
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [sortKey, setSortKey] = useState('');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [relationOptions, setRelationOptions] = useState<Record<string, { value: string; label: string }[]>>({});

  const singular = title.replace(/ies$/i, 'y').replace(/s$/i, '');

  useEffect(() => {
    const relations = [...new Set(fields.filter((f) => f.relation).map((f) => f.relation as string))];
    if (!relations.length) return;
    let mounted = true;
    Promise.all(relations.map(async (entity) => {
      const res = await fetch(`/api/${entity}`);
      const data = await res.json();
      const rows = Array.isArray(data) ? data : Array.isArray(data?.warehouses) ? data.warehouses : [];
      return [entity, rows.filter((r: Record<string, unknown>) => r.status !== 'ARCHIVED' && r.status !== 'INACTIVE').map((r: Record<string, unknown>) => ({ value: String(r.id), label: String(r.name ?? r.code ?? r.id) }))] as const;
    })).then((pairs) => { if (mounted) setRelationOptions(Object.fromEntries(pairs)); }).catch(() => {});
    return () => { mounted = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entity]);

  const fieldOptions = (f: MasterField) => f.options ?? (f.relation ? relationOptions[f.relation] ?? [] : []);
  const isSelect = (f: MasterField) => f.type === 'select' || Boolean(f.relation);
  const displayValue = (key: string, raw: unknown) => {
    const f = fields.find((x) => x.key === key);
    if (!f || !isSelect(f)) return raw;
    const opt = fieldOptions(f).find((o) => o.value === String(raw ?? ''));
    return opt ? opt.label : raw;
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/masters/${entity}`);
      const data = await res.json();
      if (res.ok) setRows(Array.isArray(data) ? data : []);
      else setMessage(data.error ?? 'Failed to load');
    } finally {
      setLoading(false);
    }
  }, [entity]);

  useEffect(() => {
    let mounted = true;
    const fetchData = async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/masters/${entity}`);
        const data = await res.json();
        if (!mounted) return;
        if (res.ok) setRows(Array.isArray(data) ? data : []);
        else setMessage(data.error ?? 'Failed to load');
      } finally {
        if (mounted) setLoading(false);
      }
    };
    fetchData();
    return () => { mounted = false; };
  }, [entity]);

  const create = async () => {
    setMessage('');
    const res = await fetch(`/api/masters/${entity}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      // Blank optional fields are left out so the server applies its defaults.
      body: JSON.stringify(Object.fromEntries(Object.entries(form).filter(([, v]) => String(v ?? '').trim() !== ''))),
    });
    const data = await res.json();
    if (!res.ok) { setMessage(data.error ?? 'Create failed'); return; }
    setMessage(`${singular} created`);
    setForm({});
    setShowAdd(false);
    load();
  };

  const startEdit = (row: Record<string, unknown>) => {
    setEditingId(String(row.id));
    setEditValues(Object.fromEntries(fields.map((f) => [f.key, row[f.key] == null ? '' : String(row[f.key])])));
  };

  const saveEdit = async () => {
    if (!editingId) return;
    const res = await fetch(`/api/masters/${entity}/${editingId}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(editValues),
    });
    const data = await res.json();
    setMessage(res.ok ? 'Updated' : (data.error ?? 'Update failed'));
    if (res.ok) setEditingId(null);
    load();
  };

  const archive = async (id: string) => {
    if (!window.confirm('Archive this record? It stays in history but is marked inactive.')) return;
    const res = await fetch(`/api/masters/${entity}/${id}`, { method: 'DELETE' });
    const data = await res.json();
    setMessage(res.ok ? 'Archived' : (data.error ?? 'Archive failed'));
    load();
  };

  const statusChip = (status: string) => (
    <span className={`erp-pill ${status === 'ACTIVE' ? 'erp-pill-good' : status === 'INACTIVE' ? 'erp-pill-neutral' : 'erp-pill-warn'}`}>
      {status}
    </span>
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return rows;
    return rows.filter((row) => columns.some((c) => String(row[c] ?? '').toLowerCase().includes(term)));
  }, [rows, columns, search]);

  const toggleSort = (key: string) => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDir('asc'); }
  };
  const sorted = useMemo(() => {
    if (!sortKey) return filtered;
    return [...filtered].sort((a, b) => {
      const av = a[sortKey], bv = b[sortKey];
      const an = Number(av), bn = Number(bv);
      const numeric = av !== '' && bv !== '' && av != null && bv != null && Number.isFinite(an) && Number.isFinite(bn);
      const cmp = numeric ? an - bn : String(av ?? '').localeCompare(String(bv ?? ''), undefined, { numeric: true, sensitivity: 'base' });
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [filtered, sortKey, sortDir]);

  const firstColumn = columns[0];

  if (initialLoading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="erp-eyebrow"><FiLayers className="h-3.5 w-3.5" /> Master Data</p>
          <h1 className="erp-page-title">{title}</h1>
          {subtitle && <p className="erp-page-sub">{subtitle}</p>}
        </div>
        {canEdit && (
          <Button onClick={() => setShowAdd(v => !v)} className="shrink-0">
            <FiPlus className="h-4 w-4" />
            Add {singular}
          </Button>
        )}
      </div>

      {message && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-medium text-blue-700 dark:border-blue-400/25 dark:bg-blue-500/10 dark:text-blue-300">
          <span>{message}</span>
          <button aria-label="Dismiss message" onClick={() => setMessage('')} className="shrink-0 opacity-70 hover:opacity-100"><FiX className="h-4 w-4" /></button>
        </div>
      )}

      {showAdd && canEdit && (
        <div className="erp-panel">
          <div className="erp-panel-head">
            <div>
              <h2 className="erp-panel-title">New {singular}</h2>
              <p className="erp-panel-sub">Fill in the fields below and save.</p>
            </div>
            <button onClick={() => setShowAdd(false)} className="erp-icon-btn" title="Close"><FiX className="h-4 w-4" /></button>
          </div>
          <div className="erp-panel-body">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {fields.map((f) => (
                isSelect(f) ? (
                  <Select
                    key={f.key}
                    label={f.label}
                    required={!f.optional}
                    value={form[f.key] ?? ''}
                    onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                  >
                    <option value="">Select {f.label}</option>
                    {fieldOptions(f).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </Select>
                ) : (
                  <Input
                    key={f.key}
                    label={f.label}
                    required={!f.optional}
                    type={f.type === 'number' || f.type === 'date' ? f.type : 'text'}
                    step={f.type === 'number' ? 'any' : undefined}
                    min={f.type === 'number' ? 0 : undefined}
                    value={form[f.key] ?? ''}
                    onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                    placeholder={f.placeholder ?? f.label}
                  />
                )
              ))}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button onClick={create} disabled={!fields.every((f) => f.optional || (form[f.key] ?? '').trim())}>
                <FiPlus className="h-4 w-4" /> Create {singular}
              </Button>
              <Button variant="outline" onClick={() => { setShowAdd(false); setForm({}); }}>Cancel</Button>
            </div>
          </div>
        </div>
      )}

      <div className="erp-toolbar">
        <div className="erp-search">
          <FiSearch />
          <input
            type="text"
            placeholder={`Search ${title.toLowerCase()}...`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-xl border border-gray-200 bg-white py-2 text-sm text-gray-900 shadow-sm placeholder:text-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25 dark:border-white/10 dark:bg-[#0c1627] dark:text-slate-100 dark:placeholder:text-slate-500"
          />
        </div>
        {search && (
          <button onClick={() => setSearch('')} className="erp-chip" style={{ cursor: 'pointer' }}>
            <FiX className="h-3.5 w-3.5" /> Clear search
          </button>
        )}
        <span className="erp-chip"><strong>{filtered.length}</strong> of {rows.length} records</span>
      </div>

      <div className="erp-panel">
        <div className="erp-panel-head">
          <div>
            <h2 className="erp-panel-title">{title}</h2>
            <p className="erp-panel-sub">Manage your {title.toLowerCase()} records</p>
          </div>
          <span className="erp-chip">{rows.length} total</span>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead>
              <tr>
                {columns.map((c) => (
                  <th key={c} className="sortable px-5 py-3.5" onClick={() => toggleSort(c)} aria-sort={sortKey === c ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                    {humanize(c)}
                    <span className="sort-ind" aria-hidden="true">{sortKey === c ? (sortDir === 'asc' ? '▲' : '▼') : '↕'}</span>
                  </th>
                ))}
                <th className="px-5 py-3.5 text-center">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                [0, 1, 2].map((i) => (
                  <tr key={i}>
                    <td colSpan={columns.length + 1} className="px-5 py-3">
                      <div className="h-8 animate-pulse rounded-lg bg-gray-100 dark:bg-white/[0.06]" />
                    </td>
                  </tr>
                ))
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={columns.length + 1} className="px-5 py-4">
                    <div className="erp-empty">
                      <div className="erp-empty-icon"><FiLayers className="h-5 w-5" /></div>
                      <p className="erp-empty-title">{rows.length === 0 ? `No ${title.toLowerCase()} yet` : 'No matching records'}</p>
                      <p className="erp-empty-text">{rows.length === 0 ? `Add your first ${singular.toLowerCase()} to get started.` : 'Try a different search term.'}</p>
                    </div>
                  </td>
                </tr>
              ) : sorted.map((row) => {
                const id = String(row.id);
                const editing = editingId === id;
                return (
                  <tr key={id}>
                    {columns.map((key) => (
                      <td key={key} className="px-5 py-4 text-gray-900 dark:text-slate-100">
                        {editing && fields.some((f) => f.key === key) ? (
                          isSelect(fields.find((f) => f.key === key) as MasterField) ? (
                            <Select
                              value={editValues[key] ?? ''}
                              onChange={(e) => setEditValues({ ...editValues, [key]: e.target.value })}
                              className="w-full py-1"
                            >
                              <option value="">Select</option>
                              {fieldOptions(fields.find((f) => f.key === key) as MasterField).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                            </Select>
                          ) : (
                            <Input
                              aria-label={fields.find((f) => f.key === key)?.label}
                              type={fields.find((f) => f.key === key)?.type ?? 'text'}
                              {...(fields.find((f) => f.key === key)?.type === 'number' ? { step: 'any', min: 0 } : {})}
                              value={fields.find((f) => f.key === key)?.type === 'date' ? (editValues[key] ?? '').slice(0, 10) : editValues[key] ?? ''}
                              onChange={(e) => setEditValues({ ...editValues, [key]: e.target.value })}
                              className="w-full py-1"
                            />
                          )
                        ) : key === 'status' ? (
                          statusChip(String(row[key] ?? 'ACTIVE'))
                        ) : key === firstColumn ? (
                          <div className="flex items-center gap-3">
                            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 text-xs font-bold text-white shadow-[0_6px_14px_-6px_rgba(59,130,246,0.7)]">
                              {String(row[key] ?? '?').charAt(0).toUpperCase()}
                            </span>
                            <span className="font-semibold">{String(row[key] ?? '—')}</span>
                          </div>
                        ) : (
                          titleize(displayValue(key, row[key]) ?? '—')
                        )}
                      </td>
                    ))}
                    <td className="px-5 py-4">
                      <div className="flex items-center justify-end gap-1">
                        {canEdit && editing ? (
                          <>
                            <button onClick={saveEdit} className="erp-icon-btn" title="Save"><FiCheck className="h-4 w-4" /></button>
                            <button onClick={() => setEditingId(null)} className="erp-icon-btn" title="Cancel"><FiX className="h-4 w-4" /></button>
                          </>
                        ) : canEdit && (
                          <>
                            <button onClick={() => startEdit(row)} className="erp-icon-btn info" title="Edit"><FiEdit2 className="h-4 w-4" /></button>
                            {row.status !== 'INACTIVE' && (
                              <button onClick={() => archive(id)} className="erp-icon-btn danger" title="Archive"><FiArchive className="h-4 w-4" /></button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
