'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import {
  FiAlertTriangle, FiBox, FiLoader, FiPackage, FiPieChart, FiTrendingUp, FiX,
} from 'react-icons/fi';

interface ReportRow {
  warehouseId: string;
  warehouseName: string;
  value: number;
  itemCount: number;
}

const TOOLTIP = {
  backgroundColor: '#ffffff',
  border: '1px solid #e2e8f0',
  borderRadius: '12px',
  color: '#0f172a',
  boxShadow: '0 16px 38px rgba(2, 8, 23, 0.22)',
  fontSize: '12.5px',
  fontWeight: 500,
};
const AXIS = '#94a3b8';
const GRID = 'rgba(148, 163, 184, 0.22)';
const COLORS = ['#3b82f6', '#22c55e', '#f59e0b', '#8b5cf6', '#14b8a6', '#ef4444'];

const inr = (value: number) => '₹' + value.toLocaleString('en-IN', { maximumFractionDigits: 2 });

export default function ReportsPage() {
  const [totalValue, setTotalValue] = useState(0);
  const [lowStockCount, setLowStockCount] = useState(0);
  const [outOfStockCount, setOutOfStockCount] = useState(0);
  const [healthyCount, setHealthyCount] = useState(0);
  const [warehouseRows, setWarehouseRows] = useState<ReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedWarehouse, setSelectedWarehouse] = useState<ReportRow | null>(null);
  const [drilldownItems, setDrilldownItems] = useState<any[]>([]);
  const [drilldownLoading, setDrilldownLoading] = useState(false);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [invRes, prodRes, whRes] = await Promise.all([
          fetch('/api/inventory'),
          fetch('/api/products'),
          fetch('/api/warehouses'),
        ]);
        const [inventory, products, warehouses] = await Promise.all([
          invRes.json(),
          prodRes.json(),
          whRes.json(),
        ]);

        const productMap: Record<string, any> = Object.fromEntries(
          (products || []).map((p: any) => [p.id, p])
        );

        let value = 0;
        let lowStock = 0;
        let outOfStock = 0;
        let healthy = 0;

        for (const item of inventory || []) {
          const product = productMap[item.productId] || {};
          value += (product.price || 0) * (item.availableQuantity || 0);
          if (item.availableQuantity === 0) {
            outOfStock++;
          } else if (product.minQuantity > 0 && item.availableQuantity <= product.minQuantity) {
            lowStock++;
          } else {
            healthy++;
          }
        }

        const rows: ReportRow[] = (warehouses || []).map((wh: any) => {
          const whItems = (inventory || []).filter((i: any) => i.warehouseId === wh.id);
          const whValue = whItems.reduce((sum: number, i: any) => {
            const product = productMap[i.productId] || {};
            return sum + (product.price || 0) * (i.availableQuantity || 0);
          }, 0);
          return {
            warehouseId: wh.id,
            warehouseName: wh.name,
            value: whValue,
            itemCount: whItems.length,
          };
        });

        setTotalValue(value);
        setLowStockCount(lowStock);
        setOutOfStockCount(outOfStock);
        setHealthyCount(healthy);
        setWarehouseRows(rows);
      } catch (error) {
        console.error('Failed to fetch report data:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, []);

  const totalItems = healthyCount + lowStockCount + outOfStockCount;
  const healthRows = useMemo(() => [
    { name: 'In Stock', value: healthyCount, color: '#22c55e' },
    { name: 'Low Stock', value: lowStockCount, color: '#f59e0b' },
    { name: 'Out of Stock', value: outOfStockCount, color: '#ef4444' },
  ].filter((r) => r.value > 0), [healthyCount, lowStockCount, outOfStockCount]);

  const chartRows = useMemo(
    () => warehouseRows.map((r) => ({ name: r.warehouseName, value: r.value, items: r.itemCount })),
    [warehouseRows],
  );
  const maxValue = Math.max(...warehouseRows.map((r) => r.value), 0);

  const openWarehouse = (row: ReportRow) => {
    setSelectedWarehouse(row);
    setDrilldownLoading(true);
    Promise.all([
      fetch(`/api/inventory?warehouseId=${row.warehouseId}`).then((r) => r.json()),
      fetch('/api/products').then((r) => r.json()),
    ]).then(([inv, prods]) => {
      const enriched = (Array.isArray(inv) ? inv : []).map((item: any) => {
        const p = (prods || []).find((p: any) => p.id === item.productId) || {};
        return { ...item, productName: p.name || item.productId, sku: p.sku || '', price: p.price || 0, unitType: p.unitType || '' };
      });
      setDrilldownItems(enriched);
    }).catch(() => setDrilldownItems([]))
      .finally(() => setDrilldownLoading(false));
  };

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="h-12 w-12 animate-spin rounded-full border-2 border-blue-500/25 border-t-blue-500"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="erp-eyebrow"><FiTrendingUp className="h-3.5 w-3.5" /> Reports & MIS</p>
          <h1 className="erp-page-title">Inventory Reports</h1>
          <p className="erp-page-sub">Valuation, low-stock alerts, and warehouse performance at a glance.</p>
        </div>
        <div className="flex items-center gap-2 rounded-full border border-blue-400/20 bg-blue-500/10 px-3.5 py-1.5 text-xs font-semibold text-blue-600 dark:text-blue-300">
          <span className="h-1.5 w-1.5 rounded-full bg-blue-500 animate-pulse" />
          Live inventory snapshot
        </div>
      </div>

      {/* KPI cards */}
      <div className="erp-kpi-grid">
        <div className="erp-kpi erp-kpi-blue">
          <div className="erp-kpi-copy">
            <p className="erp-kpi-label">Inventory Valuation</p>
            <p className="erp-kpi-value">{inr(totalValue)}</p>
            <p className="erp-kpi-sub">Across {warehouseRows.length} warehouse{warehouseRows.length === 1 ? '' : 's'}</p>
          </div>
          <div className="erp-kpi-icon"><span className="text-xl font-extrabold leading-none">₹</span></div>
        </div>
        <div className="erp-kpi erp-kpi-green">
          <div className="erp-kpi-copy">
            <p className="erp-kpi-label">Healthy Stock Items</p>
            <p className="erp-kpi-value">{healthyCount.toLocaleString('en-IN')}</p>
            <p className="erp-kpi-sub">of {totalItems.toLocaleString('en-IN')} inventory rows</p>
          </div>
          <div className="erp-kpi-icon"><FiBox className="h-6 w-6" /></div>
        </div>
        <div className="erp-kpi erp-kpi-amber">
          <div className="erp-kpi-copy">
            <p className="erp-kpi-label">Low Stock Items</p>
            <p className="erp-kpi-value">{lowStockCount.toLocaleString('en-IN')}</p>
            <p className="erp-kpi-sub">At or below minimum level</p>
          </div>
          <div className="erp-kpi-icon"><FiAlertTriangle className="h-6 w-6" /></div>
        </div>
        <div className="erp-kpi erp-kpi-red">
          <div className="erp-kpi-copy">
            <p className="erp-kpi-label">Out of Stock Items</p>
            <p className="erp-kpi-value">{outOfStockCount.toLocaleString('en-IN')}</p>
            <p className="erp-kpi-sub">Zero quantity available</p>
          </div>
          <div className="erp-kpi-icon"><FiPackage className="h-6 w-6" /></div>
        </div>
      </div>

      {/* Charts */}
      <div className="erp-chart-grid">
        <div className="erp-panel">
          <div className="erp-panel-head">
            <div>
              <h2 className="erp-panel-title">Inventory Value by Warehouse</h2>
              <p className="erp-panel-sub">Stock valuation distribution across storage locations</p>
            </div>
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-300 border border-blue-500/15">
              <FiTrendingUp className="h-4.5 w-4.5" />
            </span>
          </div>
          <div className="erp-panel-body">
            {!chartRows.some((r) => r.value > 0) ? (
              <div className="erp-empty" style={{ padding: '36px 12px' }}>
                <div className="erp-empty-icon"><FiTrendingUp className="h-5 w-5" /></div>
                <p className="erp-empty-title">No stock valuation yet</p>
                <p className="erp-empty-text">Add products with opening stock to see warehouse valuation trends.</p>
              </div>
            ) : (
              <div style={{ width: '100%', height: 260 }}>
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={chartRows} layout="vertical" margin={{ top: 4, right: 24, left: 6, bottom: 4 }}>
                    <defs>
                      <linearGradient id="reportValueBar" x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0%" stopColor="#60a5fa" />
                        <stop offset="100%" stopColor="#2563eb" />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={GRID} horizontal={false} />
                    <XAxis type="number" stroke={AXIS} fontSize={11} tick={{ fill: AXIS }} tickFormatter={(v) => (Number(v) >= 1000 ? `₹${(Number(v) / 1000).toFixed(0)}k` : `₹${v}`)} />
                    <YAxis type="category" dataKey="name" stroke={AXIS} fontSize={11.5} width={110} tick={{ fill: AXIS }} />
                    <Tooltip cursor={{ fill: 'rgba(148,163,184,0.08)' }} contentStyle={TOOLTIP} formatter={(v: any) => [inr(Number(v)), 'Value']} />
                    <Bar dataKey="value" radius={[0, 7, 7, 0]} maxBarSize={26}>
                      {chartRows.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={index % 2 === 0 ? 'url(#reportValueBar)' : COLORS[(index % (COLORS.length - 1)) + 1]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>

        <div className="erp-panel">
          <div className="erp-panel-head">
            <div>
              <h2 className="erp-panel-title">Stock Health</h2>
              <p className="erp-panel-sub">Share of inventory rows by stock status</p>
            </div>
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-violet-500/10 text-violet-600 dark:text-violet-300 border border-violet-500/15">
              <FiPieChart className="h-4.5 w-4.5" />
            </span>
          </div>
          <div className="erp-panel-body">
            {healthRows.length === 0 ? (
              <div className="erp-empty" style={{ padding: '36px 12px' }}>
                <div className="erp-empty-icon"><FiPieChart className="h-5 w-5" /></div>
                <p className="erp-empty-title">No stock records</p>
                <p className="erp-empty-text">Stock health will appear once inventory rows exist.</p>
              </div>
            ) : (
              <div className="erp-donut-wrap">
                <div style={{ width: '100%', height: 260 }}>
                  <ResponsiveContainer width="100%" height={260}>
                    <PieChart>
                      <Pie data={healthRows} dataKey="value" nameKey="name" innerRadius={68} outerRadius={98} paddingAngle={3} cornerRadius={5} stroke="var(--erp-panel)" strokeWidth={2}>
                        {healthRows.map((r) => <Cell key={r.name} fill={r.color} />)}
                      </Pie>
                      <Tooltip contentStyle={TOOLTIP} formatter={(v: any, n: any) => [`${Number(v).toLocaleString('en-IN')} (${totalItems ? Math.round((Number(v) / totalItems) * 100) : 0}%)`, String(n)]} />
                      <Legend iconType="circle" wrapperStyle={{ fontSize: 12, color: 'var(--erp-text-muted)' }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="erp-donut-center" aria-hidden="true">
                  <strong>{totalItems.toLocaleString('en-IN')}</strong>
                  <span>Total Rows</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Warehouse table */}
      <div className="erp-panel">
        <div className="erp-panel-head">
          <div>
            <h2 className="erp-panel-title">Warehouse Performance</h2>
            <p className="erp-panel-sub">Click a warehouse row to inspect its inventory details</p>
          </div>
          <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-slate-400">
            {warehouseRows.length} warehouse{warehouseRows.length === 1 ? '' : 's'}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200 dark:divide-white/[0.07]">
            <thead>
              <tr>
                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide">Warehouse</th>
                <th className="px-5 py-3 text-right text-xs font-semibold uppercase tracking-wide">Value</th>
                <th className="hidden px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide md:table-cell">Share</th>
                <th className="px-5 py-3 text-right text-xs font-semibold uppercase tracking-wide">Items</th>
              </tr>
            </thead>
            <tbody>
              {warehouseRows.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-10 text-center text-gray-400">No warehouse data found.</td>
                </tr>
              ) : warehouseRows.map((row) => {
                const share = totalValue > 0 ? (row.value / totalValue) * 100 : 0;
                const width = row.value > 0 && maxValue > 0 ? Math.max(4, (row.value / maxValue) * 100) : 0;
                const active = selectedWarehouse?.warehouseId === row.warehouseId;
                return (
                  <tr key={row.warehouseId} className={`cursor-pointer ${active ? 'bg-blue-500/[0.08]' : ''}`} onClick={() => openWarehouse(row)}>
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-300 border border-blue-500/15">
                          <FiBox className="h-4 w-4" />
                        </span>
                        <div>
                          <div className="text-sm font-semibold text-blue-600 dark:text-blue-300">{row.warehouseName}</div>
                          <div className="text-[11px] text-gray-500 dark:text-slate-400">Click to view items</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-4 text-right text-sm font-semibold tabular-nums text-gray-900 dark:text-slate-100">{inr(row.value)}</td>
                    <td className="hidden px-5 py-4 md:table-cell">
                      <div className="flex items-center gap-3">
                        <div className="erp-bar-track h-2 flex-1" style={{ maxWidth: 220 }}>
                          <span className="erp-bar-fill" style={{ width: `${width}%`, background: 'linear-gradient(90deg, #60a5fa, #2563eb)' }} />
                        </div>
                        <span className="w-12 text-right text-xs font-medium tabular-nums text-gray-500 dark:text-slate-400">{share.toFixed(1)}%</span>
                      </div>
                    </td>
                    <td className="px-5 py-4 text-right">
                      <span className="inline-flex min-w-[36px] justify-center rounded-full bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-700 dark:bg-white/[0.06] dark:text-slate-200">{row.itemCount}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {selectedWarehouse && (
        <div className="erp-panel" style={{ borderColor: 'rgba(96, 165, 250, 0.35)' }}>
          <div className="erp-panel-head">
            <div>
              <h2 className="erp-panel-title">{selectedWarehouse.warehouseName} — Inventory Details</h2>
              <p className="erp-panel-sub">{selectedWarehouse.itemCount} row{selectedWarehouse.itemCount === 1 ? '' : 's'} · {inr(selectedWarehouse.value)} valuation</p>
            </div>
            <button onClick={() => setSelectedWarehouse(null)} className="rounded-lg p-2 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-white/[0.07] dark:hover:text-slate-200" aria-label="Close details">
              <FiX className="h-5 w-5" />
            </button>
          </div>
          {drilldownLoading ? (
            <div className="flex items-center justify-center py-12">
              <FiLoader className="h-6 w-6 animate-spin text-blue-500" />
            </div>
          ) : drilldownItems.length === 0 ? (
            <div className="erp-empty">
              <div className="erp-empty-icon"><FiPackage className="h-5 w-5" /></div>
              <p className="erp-empty-title">No inventory records</p>
              <p className="erp-empty-text">This warehouse has no inventory rows yet.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200 text-sm dark:divide-white/[0.07]">
                <thead>
                  <tr>
                    <th className="px-5 py-3 text-left text-xs font-semibold uppercase">Product</th>
                    <th className="px-5 py-3 text-right text-xs font-semibold uppercase">Available</th>
                    <th className="hidden px-5 py-3 text-right text-xs font-semibold uppercase sm:table-cell">Reserved</th>
                    <th className="px-5 py-3 text-right text-xs font-semibold uppercase">Total</th>
                    <th className="px-5 py-3 text-right text-xs font-semibold uppercase">Value</th>
                  </tr>
                </thead>
                <tbody>
                  {drilldownItems.map((item: any) => (
                    <tr key={item.id}>
                      <td className="px-5 py-3.5">
                        <div className="font-medium text-gray-900 dark:text-slate-100">{item.productName}</div>
                        {item.sku && <div className="text-xs text-gray-400 dark:text-slate-500">{item.sku} · {item.unitType}</div>}
                      </td>
                      <td className="px-5 py-3.5 text-right font-semibold text-green-600 dark:text-green-300">{item.availableQuantity}</td>
                      <td className="hidden px-5 py-3.5 text-right text-yellow-600 dark:text-amber-300 sm:table-cell">{item.reservedQuantity}</td>
                      <td className="px-5 py-3.5 text-right text-gray-900 dark:text-slate-100">{item.totalQuantity}</td>
                      <td className="px-5 py-3.5 text-right text-gray-700 dark:text-slate-300">
                        {item.price > 0 ? `₹${(item.price * item.availableQuantity).toLocaleString('en-IN')}` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
