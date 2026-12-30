'use client';
import PageLoader, { useInitialPageLoading } from '@/components/PageLoader';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import {
  FiAlertTriangle, FiCheckCircle, FiDatabase, FiFileText, FiRefreshCw, FiTrendingUp, FiUsers,
} from 'react-icons/fi';

interface Batch {
  id: string; fileName: string; status: string; importMode: string;
  totalRows: number; validRows: number; warningRows: number; errorRows: number;
  exceptionCount: number; resolvedCount: number; createdAt: string;
}

const money = (v: unknown) => '₹' + Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const count = (v: unknown) => Number(v || 0).toLocaleString('en-IN');
const COLORS = ['#60a5fa', '#4ade80', '#facc15', '#f87171', '#a78bfa', '#38bdf8'];
const TOOLTIP = {
  backgroundColor: '#111c2e', border: '1px solid rgba(148,163,184,.25)', borderRadius: 10,
  color: '#eef4ff', fontSize: 12, boxShadow: '0 16px 36px rgba(2,8,23,.45)',
};

export default function DmrDashboardPage() {
  const [summary, setSummary] = useState<Record<string, unknown>>({});
  const [batches, setBatches] = useState<Batch[]>([]);
  const [report, setReport] = useState<Record<string, unknown>>({});
  const [filters, setFilters] = useState({ dateFrom: '', dateTo: '', batchId: '', vendor: '', material: '' });
  const [loading, setLoading] = useState(true);
  const initialLoading = useInitialPageLoading(loading);
  const [error, setError] = useState('');

  const query = useMemo(() => {
    const sp = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => { if (v) sp.set(k, v); });
    return sp.toString();
  }, [filters]);

  const load = useCallback(async () => {
    try {
      const [register, reportRes] = await Promise.all([
        fetch('/api/dmr?page=1&pageSize=1&' + query),
        fetch('/api/dmr/reports?type=summary&' + query),
      ]);
      if (!register.ok) throw new Error('Could not load DMR metrics (' + register.status + ')');
      const data = await register.json();
      setSummary(data.summary || {});
      setBatches(data.batches || []);
      if (reportRes.ok) setReport(await reportRes.json());
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load DMR metrics');
      setSummary({});
      setBatches([]);
      setReport({});
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);

  const exceptionTotal = batches.reduce((sum, b) => sum + Number(b.exceptionCount || 0), 0);
  const exceptionResolved = batches.reduce((sum, b) => sum + Number(b.resolvedCount || 0), 0);
  const trend = useMemo(() => {
    const rows = Array.isArray(report.monthlyTrend) ? [...report.monthlyTrend] as Array<Record<string, unknown>> : [];
    return rows.reverse().map((r) => ({
      month: String(r.month ?? ''),
      receipt: Number(r.totalBillAmount ?? 0),
      lines: Number(r.rowCount ?? 0),
    }));
  }, [report]);
  const vendors = useMemo(() => (Array.isArray(report.vendorSummary) ? report.vendorSummary as Array<Record<string, unknown>> : []).slice(0, 6).map((r, i) => ({
    name: String(r.vendor ?? 'Unnamed vendor'),
    value: Number(r.totalBillAmount ?? 0),
    color: COLORS[i % COLORS.length],
  })), [report]);
  const materials = useMemo(() => (Array.isArray(report.materialSummary) ? report.materialSummary as Array<Record<string, unknown>> : []).slice(0, 6).map((r, i) => ({
    name: String(r.material ?? 'Unnamed material'),
    value: Number(r.totalBillAmount ?? 0),
    color: COLORS[i % COLORS.length],
  })), [report]);

  const cards = [
    { label: 'DMR Entries', value: count(summary.totalRows), sub: 'Historical register lines', tone: 'erp-kpi-blue', icon: FiFileText },
    { label: 'Unique MRNs', value: count(summary.uniqueMrns), sub: 'Distinct legacy receipt refs', tone: 'erp-kpi-violet', icon: FiDatabase },
    { label: 'Receipt Value', value: money(summary.totalBillAmount), sub: 'Recorded bill amount', tone: 'erp-kpi-green', icon: FiTrendingUp },
    { label: 'Open Exceptions', value: count(Math.max(0, exceptionTotal - exceptionResolved)), sub: `${count(exceptionResolved)} of ${count(exceptionTotal)} resolved`, tone: 'erp-kpi-amber', icon: FiAlertTriangle },
  ];
  const secondCards = [
    { label: 'Valid Lines', value: count(summary.validRows), tone: 'erp-kpi-green', icon: FiCheckCircle },
    { label: 'Warning Lines', value: count(summary.warningRows), tone: 'erp-kpi-amber', icon: FiAlertTriangle },
    { label: 'Error Lines', value: count(summary.errorRows), tone: 'erp-kpi-red', icon: FiAlertTriangle },
    { label: 'Import Batches', value: count(batches.length), tone: 'erp-kpi-blue', icon: FiDatabase },
  ];
  const financeCards = [
    ['Total Quantity', count(summary.totalQty)],
    ['Taxable Amount', money(summary.totalAmount)],
    ['GST / IGST Amount', money(summary.totalGst)],
    ['CGST Amount', money(summary.totalCgst)],
    ['Total Tax', money(summary.totalTax ?? (Number(summary.totalGst || 0) + Number(summary.totalCgst || 0)))],
    ['Freight', money(summary.totalFreight)],
    ['Suppliers', count(summary.uniqueVendors)],
    ['Materials', count(summary.uniqueMaterials)],
  ] as Array<[string, string]>;

  if (initialLoading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="erp-eyebrow"><FiTrendingUp className="h-3.5 w-3.5" /> DMR Register</p>
          <h1 className="erp-page-title">DMR Dashboard</h1>
          <p className="erp-page-sub">Historical material register metrics for your company. Read-only - never changes stock.</p>
        </div>
        <button onClick={load} className="erp-chip shrink-0" style={{ cursor: 'pointer' }}>
          <FiRefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-400/25 dark:bg-red-500/10 dark:text-red-300">{error}</div>}

      <div className="erp-kpi-grid">
        {cards.map(({ label, value, sub, tone, icon: Icon }) => (
          <div key={label} className={`erp-kpi ${tone}`}>
            <div className="erp-kpi-copy">
              <p className="erp-kpi-label">{label}</p>
              <p className="erp-kpi-value">{loading ? '…' : value}</p>
              <p className="erp-kpi-sub">{sub}</p>
            </div>
            <div className="erp-kpi-icon"><Icon className="h-6 w-6" /></div>
          </div>
        ))}
      </div>

      <div className="erp-kpi-grid">
        {secondCards.map(({ label, value, tone, icon: Icon }) => (
          <div key={label} className={`erp-kpi ${tone}`}>
            <div className="erp-kpi-copy">
              <p className="erp-kpi-label">{label}</p>
              <p className="erp-kpi-value">{loading ? '…' : value}</p>
            </div>
            <div className="erp-kpi-icon"><Icon className="h-6 w-6" /></div>
          </div>
        ))}
      </div>

      <div className="erp-panel">
        <div className="erp-panel-head">
          <div>
            <h2 className="erp-panel-title">Filters</h2>
            <p className="erp-panel-sub">Metrics and charts below respond to these filters</p>
          </div>
          {(filters.dateFrom || filters.dateTo || filters.batchId || filters.vendor || filters.material) && (
            <button onClick={() => setFilters({ dateFrom: '', dateTo: '', batchId: '', vendor: '', material: '' })} className="erp-chip" style={{ cursor: 'pointer' }}>Clear all</button>
          )}
        </div>
        <div className="erp-panel-body">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <label className="erp-field"><span>Date from</span><input type="date" value={filters.dateFrom} onChange={e => setFilters(f => ({ ...f, dateFrom: e.target.value }))} /></label>
            <label className="erp-field"><span>Date to</span><input type="date" value={filters.dateTo} onChange={e => setFilters(f => ({ ...f, dateTo: e.target.value }))} /></label>
            <label className="erp-field"><span>Import batch</span>
              <select value={filters.batchId} onChange={e => setFilters(f => ({ ...f, batchId: e.target.value }))}>
                <option value="">All batches</option>
                {batches.map((b, i) => <option key={b.id || i} value={b.id}>{b.fileName}</option>)}
              </select>
            </label>
            <label className="erp-field"><span>Supplier</span><input placeholder="Vendor text" value={filters.vendor} onChange={e => setFilters(f => ({ ...f, vendor: e.target.value }))} /></label>
            <label className="erp-field"><span>Material</span><input placeholder="Material name" value={filters.material} onChange={e => setFilters(f => ({ ...f, material: e.target.value }))} /></label>
          </div>
        </div>
      </div>

      <div className="erp-chart-grid">
        <div className="erp-panel">
          <div className="erp-panel-head">
            <div><h2 className="erp-panel-title">Monthly Receipt Value</h2><p className="erp-panel-sub">Recorded bill amount per month</p></div>
            <span className="erp-chip"><FiTrendingUp className="h-3.5 w-3.5" /> Historical</span>
          </div>
          <div className="erp-panel-body">
            {trend.length === 0 ? <div className="erp-empty"><div className="erp-empty-icon"><FiTrendingUp className="h-5 w-5" /></div><p className="erp-empty-title">No dated rows</p><p className="erp-empty-text">Import a DMR workbook with receipt dates to see the trend.</p></div>
              : <div style={{ width: '100%', height: 260 }}>
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={trend} margin={{ top: 6, right: 8, left: -6, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,.22)" vertical={false} />
                    <XAxis dataKey="month" tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v: number) => v >= 1000 ? `${Math.round(v / 1000)}k` : String(v)} />
                    <Tooltip contentStyle={TOOLTIP} cursor={{ fill: 'rgba(148,163,184,.08)' }} formatter={(v: unknown, n: unknown) => [money(v), n === 'receipt' ? 'Receipt value' : 'Lines']} />
                    <Bar dataKey="receipt" radius={[6, 6, 0, 0]} maxBarSize={38} fill="#60a5fa" />
                  </BarChart>
                </ResponsiveContainer>
              </div>}
          </div>
        </div>

        <div className="erp-panel">
          <div className="erp-panel-head">
            <div><h2 className="erp-panel-title">Top Suppliers</h2><p className="erp-panel-sub">By recorded bill amount</p></div>
            <span className="erp-chip"><FiUsers className="h-3.5 w-3.5" /> {count(summary.uniqueVendors)} total</span>
          </div>
          <div className="erp-panel-body">
            {vendors.length === 0 ? <div className="erp-empty"><div className="erp-empty-icon"><FiUsers className="h-5 w-5" /></div><p className="erp-empty-title">No supplier data</p><p className="erp-empty-text">Supplier totals appear after a DMR import.</p></div>
              : <div className="erp-bar-list">{vendors.map((v, vi) => {
                const max = Math.max(...vendors.map(x => x.value), 1);
                return <div key={v.name + '-' + vi} className="erp-bar-row">
                  <span className="erp-bar-label" title={v.name}>{v.name}</span>
                  <div className="erp-bar-track"><span className="erp-bar-fill" style={{ width: `${Math.max(4, (v.value / max) * 100)}%`, background: v.color }} /></div>
                  <span className="erp-bar-value">{money(v.value)}</span>
                </div>;
              })}</div>}
          </div>
        </div>
      </div>

      <div className="erp-chart-grid">
        <div className="erp-panel">
          <div className="erp-panel-head"><div><h2 className="erp-panel-title">Top Materials</h2><p className="erp-panel-sub">By recorded bill amount</p></div></div>
          <div className="erp-panel-body">
            {materials.length === 0 ? <div className="erp-empty"><div className="erp-empty-icon"><FiFileText className="h-5 w-5" /></div><p className="erp-empty-title">No material data</p></div>
              : <div className="erp-bar-list">{materials.map((v, mi) => {
                const max = Math.max(...materials.map(x => x.value), 1);
                return <div key={v.name + '-' + mi} className="erp-bar-row">
                  <span className="erp-bar-label" title={v.name}>{v.name}</span>
                  <div className="erp-bar-track"><span className="erp-bar-fill" style={{ width: `${Math.max(4, (v.value / max) * 100)}%`, background: v.color }} /></div>
                  <span className="erp-bar-value">{money(v.value)}</span>
                </div>;
              })}</div>}
          </div>
        </div>
        <div className="erp-panel">
          <div className="erp-panel-head"><div><h2 className="erp-panel-title">Register Totals</h2><p className="erp-panel-sub">Financial and master-data totals</p></div></div>
          <div className="erp-panel-body">
            <div className="erp-detail-grid">
              {financeCards.map(([label, value]) => <div key={label} className="erp-detail-tile"><span className="erp-detail-label">{label}</span><div className="erp-detail-value">{loading ? '…' : value}</div></div>)}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
