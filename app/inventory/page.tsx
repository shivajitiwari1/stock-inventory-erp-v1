'use client';
import PageLoader from '@/components/PageLoader';

import { useEffect, useState, useMemo } from 'react';
import { FiSearch, FiFilter, FiDownload, FiBox, FiLayers, FiX } from 'react-icons/fi';
import { useSearchParams } from 'next/navigation';
import ExcelJS from 'exceljs';
import { formatDate } from '@/lib/format';

interface InventoryItem {
  id: string;
  productId: string;
  warehouseId: string;
  productName: string;
  warehouseName: string;
  warehouseArchived: boolean;
  availableQuantity: number;
  reservedQuantity: number;
  totalQuantity: number;
  minQuantity: number;
  lastUpdated: string;
  status: 'out' | 'low' | 'good';
  overall: 'out' | 'low' | 'good';
  [key: string]: any;
}

const UNSTOCKED = 'Not stocked yet';
/** Filters the dashboard links to; the all-* ones judge a product across every warehouse. */
const LINKED_FILTERS = ['available', 'all-low', 'all-out', 'good', 'low', 'out'];

export default function InventoryPage() {
  const linkedFilter = useSearchParams().get('status') ?? '';
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [warehouseFilter, setWarehouseFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState(LINKED_FILTERS.includes(linkedFilter) ? linkedFilter : '');
  const [showArchivedWh, setShowArchivedWh] = useState(false);
  const [sortKey, setSortKey] = useState('');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [invRes, prodRes, whRes] = await Promise.all([
          fetch('/api/inventory'),
          fetch('/api/products'),
          fetch('/api/warehouses'),
        ]);
        const [invData, products, warehouses] = await Promise.all([
          invRes.json(), prodRes.json(), whRes.json(),
        ]);

        const level = (available: number, min: number) => available <= 0 ? 'out' : available <= min ? 'low' : 'good';
        const productById = new Map<string, any>((products || []).map((p: any) => [p.id, p]));
        const warehouseById = new Map<string, any>((warehouses || []).map((w: any) => [w.id, w]));
        const totals = new Map<string, number>();
        for (const item of invData || []) totals.set(item.productId, (totals.get(item.productId) || 0) + (Number(item.availableQuantity) || 0));
        const unstocked = (products || []).filter((p: any) => !totals.has(p.id))
          .map((p: any) => ({ id: 'none-' + p.id, productId: p.id, warehouseId: '', reservedQuantity: 0, totalQuantity: 0, lastUpdated: '' }));

        const enriched = [...(invData || []), ...unstocked].map((item: any) => {
          const product = productById.get(item.productId) || {};
          const warehouse = item.warehouseId ? warehouseById.get(item.warehouseId) || {} : { name: UNSTOCKED };
          const availableQuantity = Number(item.availableQuantity) || 0;
          const minQuantity = Number(product.minQuantity) || 0;
          return {
            ...item,
            productName: product.name || 'Unknown Product',
            warehouseName: warehouse.name || 'Unknown Warehouse',
            warehouseArchived: warehouse.status === 'ARCHIVED',
            availableQuantity,
            minQuantity,
            status: level(availableQuantity, minQuantity),
            overall: level(totals.get(item.productId) || 0, minQuantity),
          };
        });

        setInventory(enriched);
      } catch (error) {
        console.error('Failed to fetch inventory:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  // Derived filter options
  const warehouses = useMemo(() => [...new Set(inventory.map(i => i.warehouseName))], [inventory]);

  const handleSort = (key: string) => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDir('asc'); }
  };

  // Filtered list
  const filtered = useMemo(() => {
    const base = inventory.filter(item => {
      const companyWide = statusFilter.startsWith('all-');
      if (!showArchivedWh && !companyWide && item.warehouseArchived) return false;
      const matchSearch = !search ||
        item.productName.toLowerCase().includes(search.toLowerCase()) ||
        item.warehouseName.toLowerCase().includes(search.toLowerCase());
      const matchWarehouse = !warehouseFilter || item.warehouseName === warehouseFilter;
      const matchStatus = !statusFilter
        || (companyWide ? item.overall === statusFilter.slice(4) : statusFilter === 'available' ? item.availableQuantity > 0 : item.status === statusFilter);
      return matchSearch && matchWarehouse && matchStatus;
    });
    if (!sortKey) return base;
    const statusRank: Record<string, number> = { out: 0, low: 1, good: 2 };
    return [...base].sort((a, b) => {
      const av = sortKey === 'status' ? statusRank[a.status] : a[sortKey != null ? sortKey : ''] ?? '';
      const bv = sortKey === 'status' ? statusRank[b.status] : b[sortKey != null ? sortKey : ''] ?? '';
      const an = Number(av), bn = Number(bv);
      const numeric = av !== '' && bv !== '' && av != null && bv != null && Number.isFinite(an) && Number.isFinite(bn);
      const cmp = numeric ? an - bn : String(av ?? '').localeCompare(String(bv ?? ''), undefined, { numeric: true, sensitivity: 'base' });
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [inventory, search, warehouseFilter, statusFilter, showArchivedWh, sortKey, sortDir]);

  const exportXLS = async () => {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Stock ERP';
    wb.created = new Date();

    const ws = wb.addWorksheet('Inventory', {
      views: [{ state: 'frozen', ySplit: 1 }],
    });

    const columns = [
      { header: 'Product Name',  key: 'productName',        width: 28 },
      { header: 'Warehouse',     key: 'warehouseName',      width: 22 },
      { header: 'Available Qty', key: 'availableQuantity',  width: 14 },
      { header: 'Reserved Qty',  key: 'reservedQuantity',   width: 14 },
      { header: 'Total Qty',     key: 'totalQuantity',      width: 12 },
      { header: 'Min Qty',       key: 'minQuantity',        width: 10 },
      { header: 'Status',        key: 'status',             width: 14 },
      { header: 'Last Updated',  key: 'lastUpdated',        width: 16 },
    ];
    ws.columns = columns;

    // Style header row (app theme: blue header, white text)
    const headerRow = ws.getRow(1);
    headerRow.height = 26;
    headerRow.eachCell(cell => {
      cell.font = { bold: true, size: 12, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2563EB' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.border = {
        top:    { style: 'thin',   color: { argb: 'FF1D4ED8' } },
        bottom: { style: 'medium', color: { argb: 'FF1E3A8A' } },
        left:   { style: 'thin',   color: { argb: 'FF1D4ED8' } },
        right:  { style: 'thin',   color: { argb: 'FF1D4ED8' } },
      };
    });
    // Header stays visible while scrolling; column filters enabled.
    ws.views = [{ state: 'frozen', ySplit: 1 }];
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };

    // Add data rows
    filtered.forEach((item, idx) => {
      const status = item.availableQuantity === 0 ? 'Out of Stock'
        : item.availableQuantity <= item.minQuantity ? 'Low Stock' : 'In Stock';
      const row = ws.addRow({
        productName:       item.productName,
        warehouseName:     item.warehouseName,
        availableQuantity: item.availableQuantity,
        reservedQuantity:  item.reservedQuantity || 0,
        totalQuantity:     item.totalQuantity,
        minQuantity:       item.minQuantity,
        status,
        lastUpdated:       item.lastUpdated ? new Date(item.lastUpdated).toLocaleDateString('en-IN') : '',
      });

      // Alternating row background
      const bg = idx % 2 === 0 ? 'FFFFFFFF' : 'FFF9FAFB';
      row.eachCell(cell => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
        cell.font = { size: 11 };
        cell.alignment = { vertical: 'middle' };
        cell.border = {
          top:    { style: 'hair', color: { argb: 'FFE5E7EB' } },
          bottom: { style: 'hair', color: { argb: 'FFE5E7EB' } },
          left:   { style: 'hair', color: { argb: 'FFE5E7EB' } },
          right:  { style: 'hair', color: { argb: 'FFE5E7EB' } },
        };
      });

      // Color-code Status cell
      const statusCell = row.getCell('status');
      statusCell.font = {
        size: 11, bold: true,
        color: { argb: status === 'In Stock' ? 'FF166534' : status === 'Low Stock' ? 'FF92400E' : 'FF991B1B' },
      };
    });

    // Download
    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `inventory-${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  if (loading) return <PageLoader />;

  return (
    <div className="space-y-6">

      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="erp-eyebrow"><FiLayers className="h-3.5 w-3.5" /> Warehouse Operations</p>
          <h1 className="erp-page-title">Inventory Management</h1>
          <p className="erp-page-sub">Monitor stock levels, availability and alerts across all warehouses.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            onClick={() => exportXLS()}
            className="flex items-center gap-2 bg-green-600 text-white px-4 py-2.5 rounded-xl font-semibold shadow-md hover:bg-green-700 text-sm"
          >
            <FiDownload className="h-4 w-4" />
            Export XLS
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="erp-toolbar">
        <div className="erp-search">
          <FiSearch />
          <input
            type="text"
            placeholder="Search by product or warehouse..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full rounded-xl border border-gray-200 bg-white py-2 text-sm text-gray-900 shadow-sm placeholder:text-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25 dark:border-white/10 dark:bg-[#0c1627] dark:text-slate-100 dark:placeholder:text-slate-500"
          />
        </div>
        <div className="flex items-center gap-2">
          <FiFilter className="h-4 w-4 shrink-0 text-gray-400 dark:text-slate-500" />
          <select
            aria-label="Filter by warehouse"
            value={warehouseFilter}
            onChange={e => setWarehouseFilter(e.target.value)}
            className="rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-sm text-gray-900 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25 dark:border-white/10 dark:bg-[#0c1627] dark:text-slate-100"
          >
            <option value="">All Warehouses</option>
            {warehouses.map(w => <option key={w} value={w}>{w}</option>)}
          </select>
        </div>
        <select
          aria-label="Filter by stock status"
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value)}
          className="rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-sm text-gray-900 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25 dark:border-white/10 dark:bg-[#0c1627] dark:text-slate-100"
        >
          <option value="">All Statuses</option>
          <option value="good">In Stock</option>
          <option value="low">Low Stock</option>
          <option value="out">Out of Stock</option>
          <option value="available">Any Available Stock</option>
          <option value="all-low">Low across all warehouses</option>
          <option value="all-out">Out of stock everywhere</option>
        </select>
        {(search || warehouseFilter || statusFilter) && (
          <button
            onClick={() => { setSearch(''); setWarehouseFilter(''); setStatusFilter(''); }}
            className="flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-sm font-semibold text-red-600 hover:bg-red-100 dark:border-red-400/25 dark:bg-red-500/10 dark:text-red-300"
          >
            <FiX className="h-3.5 w-3.5" /> Clear
          </button>
        )}
        <label
          onClick={() => setShowArchivedWh(v => !v)}
          className="ml-auto flex cursor-pointer select-none items-center gap-2 whitespace-nowrap text-sm font-medium text-gray-600 dark:text-slate-300"
        >
          <span className={`relative h-5 w-10 rounded-full transition-colors ${showArchivedWh ? 'bg-blue-600' : 'bg-gray-300 dark:bg-white/15'}`}>
            <span className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${showArchivedWh ? 'translate-x-5' : 'translate-x-0'}`} />
          </span>
          Show Archived
        </label>
      </div>

      {/* Table */}
      <div className="erp-panel">
        <div className="erp-panel-head">
          <div>
            <h2 className="erp-panel-title">Inventory Details</h2>
            <p className="erp-panel-sub">Showing {filtered.length} of {inventory.length} records · {new Set(filtered.map((item) => item.productId)).size} products</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="erp-pill erp-pill-good"><span className="h-1.5 w-1.5 rounded-full bg-current" /> In Stock</span>
            <span className="erp-pill erp-pill-warn"><span className="h-1.5 w-1.5 rounded-full bg-current" /> Low Stock</span>
            <span className="erp-pill erp-pill-bad"><span className="h-1.5 w-1.5 rounded-full bg-current" /> Out of Stock</span>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full">
            <thead>
              <tr>
                <th onClick={() => handleSort('productName')} className="cursor-pointer select-none px-5 py-3.5 text-left">Product {sortKey === 'productName' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th onClick={() => handleSort('warehouseName')} className="hidden cursor-pointer select-none px-5 py-3.5 text-left sm:table-cell">Warehouse {sortKey === 'warehouseName' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th onClick={() => handleSort('availableQuantity')} className="cursor-pointer select-none px-5 py-3.5 text-center">Available {sortKey === 'availableQuantity' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th onClick={() => handleSort('reservedQuantity')} className="hidden cursor-pointer select-none px-5 py-3.5 text-center md:table-cell">Reserved {sortKey === 'reservedQuantity' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th onClick={() => handleSort('totalQuantity')} className="cursor-pointer select-none px-5 py-3.5 text-center">Total {sortKey === 'totalQuantity' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th onClick={() => handleSort('minQuantity')} className="hidden cursor-pointer select-none px-5 py-3.5 text-center md:table-cell">Min Qty {sortKey === 'minQuantity' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th onClick={() => handleSort('lastUpdated')} className="hidden cursor-pointer select-none px-5 py-3.5 text-left md:table-cell">Last Updated {sortKey === 'lastUpdated' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th onClick={() => handleSort('status')} className="cursor-pointer select-none px-5 py-3.5 text-center whitespace-nowrap min-w-[120px]">Status {sortKey === 'status' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-4">
                    <div className="erp-empty">
                      <div className="erp-empty-icon"><FiBox className="h-5 w-5" /></div>
                      <p className="erp-empty-title">No inventory records found</p>
                      <p className="erp-empty-text">{search || warehouseFilter || statusFilter ? 'Try clearing some filters to see more stock rows.' : 'Add products with opening stock to see inventory here.'}</p>
                    </div>
                  </td>
                </tr>
              ) : filtered.map((item, idx) => {
                const status = item.status;
                return (
                  <tr key={item.id} className={item.warehouseArchived ? 'opacity-60' : ''}>
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <span
                          className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-blue-500/15 bg-blue-500/10 text-xs font-bold text-blue-600 dark:text-blue-300"
                          style={{ color: ['#2563eb', '#7c3aed', '#0891b2', '#059669'][idx % 4] }}
                        >
                          {item.productName.charAt(0).toUpperCase()}
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-gray-900 dark:text-slate-100">{item.productName}</div>
                          <div className="text-[11px] text-gray-400 dark:text-slate-500">Min level {item.minQuantity}</div>
                        </div>
                      </div>
                    </td>
                    <td className="hidden px-5 py-4 text-sm text-gray-600 dark:text-slate-300 sm:table-cell">
                      <div className="flex flex-wrap items-center gap-2">
                        <span>{item.warehouseName}</span>
                        {item.warehouseArchived && <span className="erp-pill erp-pill-warn">ARCHIVED</span>}
                      </div>
                    </td>
                    <td className="px-5 py-4 text-center text-sm font-semibold tabular-nums text-gray-900 dark:text-slate-100">{item.availableQuantity}</td>
                    <td className="hidden px-5 py-4 text-center text-sm tabular-nums text-gray-500 dark:text-slate-400 md:table-cell">{item.reservedQuantity || 0}</td>
                    <td className="px-5 py-4 text-center text-sm font-semibold tabular-nums text-gray-900 dark:text-slate-100">{item.totalQuantity}</td>
                    <td className="hidden px-5 py-4 text-center text-sm tabular-nums text-gray-500 dark:text-slate-400 md:table-cell">{item.minQuantity}</td>
                    <td className="hidden px-5 py-4 text-sm text-gray-500 dark:text-slate-400 md:table-cell">
                      {item.lastUpdated ? formatDate(item.lastUpdated) : '—'}
                    </td>
                    <td className="px-5 py-4 text-center whitespace-nowrap min-w-[120px]">
                      <span className={`erp-pill ${status === 'good' ? 'erp-pill-good' : status === 'low' ? 'erp-pill-warn' : 'erp-pill-bad'}`}>
                        {status === 'good' ? 'In Stock' : status === 'low' ? 'Low Stock' : 'Out of Stock'}
                      </span>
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
