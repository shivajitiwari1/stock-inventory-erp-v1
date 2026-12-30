'use client';

import React, { useState, useEffect } from 'react';
import { BarChart, Bar, LineChart, Line, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { FiPackage, FiTrendingUp, FiAlertTriangle, FiClock, FiCheckCircle, FiFileText } from 'react-icons/fi';
import { useTheme } from './ThemeContext';

export interface DashboardStats {
  totalStock: number;
  availableStock: number;
  lowStockCount: number;
  outOfStockCount: number;
  totalTrackedItems: number;
  healthyItems: number;
  lastUpdated: string;
}

export interface DashboardErpStats {
  pendingApprovals: number;
  openPurchaseOrders: number;
  totalPurchaseOrders: number;
  postedGrns: number;
  totalGrns: number;
  openMreqs: number;
  totalPrs: number;
  invoiceApprovedTotal: number;
  pendingInvoices: number;
  openCounts: number;
  dmr: { lines: number; mrns: number; billTotal: number };
}

export interface DashboardData {
  stats: DashboardStats;
  erp?: DashboardErpStats;
  stockTrend: any[];
  warehouseDistribution: any[];
  recentMovements: any[];
  products: any[];
}

const Dashboard: React.FC<{ data: DashboardData }> = ({ data }) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  // Brighter palette for dark mode so all bars are clearly visible
  const COLORS = isDark
    ? ['#60a5fa', '#4ade80', '#fcd34d', '#f87171', '#c084fc']
    : ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'];
  const chartAxisColor   = isDark ? '#e2e8f0' : '#6b7280';
  const chartGridColor   = isDark ? '#475569' : '#e5e7eb';
  // Tooltip always white with dark text for maximum readability
  const tooltipStyle = {
    backgroundColor: '#ffffff',
    border: '1px solid #e2e8f0',
    borderRadius: '10px',
    color: '#111827',
    boxShadow: '0 8px 24px rgba(0,0,0,0.15)',
    fontSize: '13px',
  };
  const tooltipLabelStyle = { color: '#1d4ed8', fontWeight: 700, marginBottom: 4 };
  const { products } = data;

  const StatCard = ({ icon: Icon, label, value, color, bgColor }: any) => (
    <div className={`relative overflow-hidden rounded-2xl shadow-lg hover:shadow-2xl transition-all duration-300 hover:-translate-y-0.5 ring-1 ring-white/10 ${bgColor}`}>
      <div className="absolute top-0 right-0 w-24 h-24 bg-white/10 rounded-full -mr-10 -mt-10"></div>
      <div className="relative p-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex-1 min-w-0">
            <p className="text-white/85 text-xs sm:text-sm font-semibold uppercase tracking-wider">{label}</p>
            <p className="text-3xl font-bold text-white mt-2 truncate">{value}</p>
          </div>
          <div className="p-3 rounded-xl bg-white/15 ring-1 ring-white/25 shadow-lg shrink-0">
            <Icon className="w-7 h-7 sm:w-8 sm:h-8 text-white" />
          </div>
        </div>
        <div className={`absolute bottom-0 left-0 h-1 bg-gradient-to-r ${color} w-full`}></div>
      </div>
    </div>
  );

  const MetricCard = ({ icon: Icon, label, value, tone, hint }: { icon: React.ComponentType<{ className?: string }>; label: string; value: string | number; tone: 'violet' | 'indigo' | 'teal' | 'amber'; hint?: string }) => {
    const tones = {
      violet: 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
      indigo: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300',
      teal: 'bg-teal-100 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300',
      amber: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
    } as const;
    return (
      <div className="rounded-2xl border border-gray-100 dark:border-slate-700/80 bg-white dark:bg-slate-800/90 p-5 shadow-lg shadow-gray-200/50 dark:shadow-black/20 flex items-center justify-between gap-3 min-w-0" title={hint}>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-slate-400">{label}</p>
          <p className="mt-1.5 text-2xl font-bold text-gray-900 dark:text-slate-100 truncate">{value}</p>
          {hint && <p className="mt-1 text-[11px] text-gray-500 dark:text-slate-400 truncate">{hint}</p>}
        </div>
        <div className={`p-3 rounded-xl shrink-0 ${tones[tone]}`}><Icon className="w-6 h-6" /></div>
      </div>
    );
  };

  return (
    <div className="space-y-8">
      {/* Main Statistics Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <StatCard
          icon={FiPackage}
          label="Total Stock Quantity"
          value={data.stats.totalStock}
          color="from-blue-500 to-blue-600"
          bgColor="bg-gradient-to-br from-blue-600 to-blue-700"
        />
        <StatCard
          icon={FiTrendingUp}
          label="Available Stock"
          value={data.stats.availableStock}
          color="from-green-500 to-green-600"
          bgColor="bg-gradient-to-br from-green-600 to-green-700"
        />
        <StatCard
          icon={FiAlertTriangle}
          label="Low Stock Alert"
          value={data.stats.lowStockCount}
          color="from-amber-500 to-orange-600"
          bgColor="bg-gradient-to-br from-amber-500 to-orange-600"
        />
        <StatCard
          icon={FiClock}
          label="Out of Stock Items"
          value={data.stats.outOfStockCount}
          color="from-red-500 to-red-600"
          bgColor="bg-gradient-to-br from-red-600 to-red-700"
        />
      </div>

      {/* ERP document statistics (real counts from the company-scoped API) */}
      {data.erp && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
            <MetricCard
              icon={FiCheckCircle}
              label="Pending Approvals"
              value={data.erp.pendingApprovals}
              tone="violet"
            />
            <MetricCard
              icon={FiFileText}
              label="Open Purchase Orders"
              value={data.erp.openPurchaseOrders}
              tone="indigo"
              hint="Issued / partial (excludes drafts)"
            />
            <MetricCard
              icon={FiPackage}
              label="Posted Goods Receipts"
              value={data.erp.postedGrns}
              tone="teal"
            />
            <MetricCard
              icon={FiTrendingUp}
              label="Approved Invoice Value"
              value={`₹${data.erp.invoiceApprovedTotal.toLocaleString('en-IN')}`}
              tone="amber"
            />
          </div>

          <div className="bg-white dark:bg-slate-800/90 rounded-2xl shadow-lg p-4 border border-gray-100 dark:border-slate-700/80 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
            <span className="font-semibold text-gray-700 dark:text-slate-200">Document pipeline</span>
            <span className="text-gray-600 dark:text-slate-300" title="Counts SUBMITTED/APPROVED MREQs (excludes DRAFT)">MREQ open: <b>{data.erp.openMreqs}</b></span>
            <span className="text-gray-600 dark:text-slate-300" title="Total PR records (all statuses)">Purchase requisitions: <b>{data.erp.totalPrs}</b></span>
            <span className="text-gray-600 dark:text-slate-300" title="Counts SUBMITTED invoices (excludes DRAFT)">Pending invoices: <b>{data.erp.pendingInvoices}</b></span>
            <span className="text-gray-600 dark:text-slate-300" title="Counts COUNTING/SUBMITTED stock counts (excludes DRAFT)">Open stock counts: <b>{data.erp.openCounts}</b></span>
            <span className="ml-auto text-xs text-gray-500 dark:text-slate-400 border border-dashed border-gray-300 dark:border-slate-600 rounded-lg px-3 py-1">
              Historical DMR: {data.erp.dmr.lines.toLocaleString('en-IN')} lines · {data.erp.dmr.mrns.toLocaleString('en-IN')} MRNs · ₹{data.erp.dmr.billTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })} recorded (not live stock)
            </span>
          </div>
        </>
      )}

      {/* Stock Summary Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Stock Trend Chart */}
        <div className="bg-white dark:bg-slate-800/90 rounded-2xl shadow-lg p-4 sm:p-6 border border-gray-100 dark:border-slate-700/80 min-w-0">
          <div className="flex items-center justify-between mb-4 sm:mb-6">
            <h3 className="text-lg sm:text-xl font-bold text-gray-800 dark:text-slate-100">Recently Updated Stock Rows</h3>
            <div className="p-2 bg-blue-100 rounded-lg dark:bg-indigo-100">
              <FiTrendingUp className="w-5 h-5 text-blue-600" />
            </div>
          </div>
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={data.stockTrend} margin={{ top: 5, right: 16, left: 8, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} />
              <XAxis dataKey="date" stroke={chartAxisColor} fontSize={11} tick={{ fill: chartAxisColor }} interval="preserveStartEnd" minTickGap={24} />
              <YAxis stroke={chartAxisColor} fontSize={11} tick={{ fill: chartAxisColor }} width={52} />
              <Tooltip contentStyle={tooltipStyle} labelStyle={tooltipLabelStyle} />
              <Legend wrapperStyle={{ color: chartAxisColor, fontSize: '12px' }} />
              <Line
                type="monotone"
                dataKey="quantity"
                stroke="#3b82f6"
                strokeWidth={3}
                dot={{ fill: '#3b82f6', strokeWidth: 2, r: 4 }}
                activeDot={{ r: 6, stroke: '#3b82f6', strokeWidth: 2, fill: isDark ? '#1e293b' : '#ffffff' }}
                name="Available Quantity"
              />
            </LineChart>
          </ResponsiveContainer>
        </div>

        {/* Warehouse Distribution */}
        <div className="bg-white dark:bg-slate-800/90 rounded-2xl shadow-lg p-4 sm:p-6 border border-gray-100 dark:border-slate-700/80 min-w-0">
          <div className="flex items-center justify-between mb-4 sm:mb-6">
            <h3 className="text-lg sm:text-xl font-bold text-gray-800 dark:text-slate-100">Stock by Warehouse</h3>
            <div className="p-2 bg-purple-100 rounded-lg dark:bg-violet-100">
              <FiPackage className="w-5 h-5 text-purple-600" />
            </div>
          </div>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart
              data={data.warehouseDistribution}
              layout="vertical"
              margin={{ top: 0, right: 20, left: 12, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} horizontal={false} />
              <XAxis type="number" stroke={chartAxisColor} fontSize={11} tick={{ fill: chartAxisColor }} />
              <YAxis type="category" dataKey="name" stroke={chartAxisColor} fontSize={12} tick={{ fill: chartAxisColor, fontWeight: 500 }} width={120} tickMargin={6} />
              <Tooltip cursor={false} contentStyle={tooltipStyle} labelStyle={tooltipLabelStyle} />
              <Bar dataKey="value" name="Available Quantity" radius={[0, 6, 6, 0]} maxBarSize={22}>
                {data.warehouseDistribution.map((entry: any, index: number) => (
                  <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Summary Statistics */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-gradient-to-br from-blue-50 to-blue-100 dark:from-blue-950/40 dark:to-blue-900/20 rounded-2xl p-6 border border-blue-200 dark:border-blue-800/50 shadow-lg shadow-blue-200/40 dark:shadow-black/20">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-3xl font-bold text-blue-600 dark:text-blue-300">{data.stats.totalStock}</div>
              <div className="text-sm text-blue-600 dark:text-blue-300/90 font-medium">Total Stock Quantity</div>
            </div>
            <div className="p-3 bg-blue-200 dark:bg-blue-500/20 rounded-xl">
              <FiPackage className="w-6 h-6 text-blue-700 dark:text-blue-300" />
            </div>
          </div>
        </div>
        <div className="bg-gradient-to-br from-green-50 to-green-100 dark:from-emerald-950/40 dark:to-emerald-900/20 rounded-2xl p-6 border border-green-200 dark:border-emerald-800/50 shadow-lg shadow-green-200/40 dark:shadow-black/20">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-3xl font-bold text-green-600 dark:text-emerald-300">
                {data.stats.totalTrackedItems > 0 ? ((data.stats.healthyItems / data.stats.totalTrackedItems) * 100).toFixed(1) : '0.0'}%
              </div>
              <div className="text-sm text-green-600 dark:text-emerald-300/90 font-medium">Stock Availability Rate</div>
              <div className="text-[11px] text-green-700/80 dark:text-emerald-200/70 mt-1">{data.stats.healthyItems} of {data.stats.totalTrackedItems} tracked items healthy</div>
            </div>
            <div className="p-3 bg-green-200 dark:bg-emerald-500/20 rounded-xl">
              <FiTrendingUp className="w-6 h-6 text-green-700 dark:text-emerald-300" />
            </div>
          </div>
        </div>
        <div className="bg-gradient-to-br from-yellow-50 to-yellow-100 dark:from-amber-950/40 dark:to-amber-900/20 rounded-2xl p-6 border border-yellow-200 dark:border-amber-800/50 shadow-lg shadow-yellow-200/40 dark:shadow-black/20">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-3xl font-bold text-yellow-600 dark:text-amber-300">{data.stats.lowStockCount + data.stats.outOfStockCount}</div>
              <div className="text-sm text-yellow-600 dark:text-amber-300/90 font-medium">Items Needing Attention</div>
            </div>
            <div className="p-3 bg-yellow-200 dark:bg-amber-500/20 rounded-xl">
              <FiAlertTriangle className="w-6 h-6 text-yellow-700 dark:text-amber-300" />
            </div>
          </div>
        </div>
      </div>

      {/* Recently Added Products */}
      <div className="bg-white dark:bg-slate-800/90 rounded-2xl shadow-lg p-6 border border-gray-100 dark:border-slate-700/80">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-2xl font-bold text-gray-800 dark:text-slate-100">Recent Activity</h2>
          <div className="p-2 bg-indigo-100 rounded-lg dark:bg-indigo-100">
            <FiClock className="w-5 h-5 text-indigo-600" />
          </div>
        </div>
        <div className="overflow-x-auto -mx-4 sm:-mx-6 px-4 sm:px-6">
          <table className="w-full min-w-[400px]">
            <thead className="bg-gray-50 dark:bg-slate-700/60 rounded-lg">
              <tr>
                <th className="px-3 sm:px-6 py-3 text-left text-xs font-semibold text-gray-600 dark:text-slate-300 uppercase tracking-wide">Product</th>
                <th className="px-3 sm:px-6 py-3 text-left text-xs font-semibold text-gray-600 dark:text-slate-300 uppercase tracking-wide">Type</th>
                <th className="px-3 sm:px-6 py-3 text-left text-xs font-semibold text-gray-600 dark:text-slate-300 uppercase tracking-wide">Qty</th>
                <th className="hidden sm:table-cell px-3 sm:px-6 py-3 text-left text-xs font-semibold text-gray-600 dark:text-slate-300 uppercase tracking-wide">Warehouse</th>
                <th className="hidden sm:table-cell px-3 sm:px-6 py-3 text-left text-xs font-semibold text-gray-600 dark:text-slate-300 uppercase tracking-wide">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-700/70">
              {data.recentMovements.slice(0, 8).map((movement: any) => (
                <tr key={movement.id} className="hover:bg-gray-50 dark:hover:bg-slate-700/40 transition-colors duration-200">
                  <td className="px-3 sm:px-6 py-3 text-sm font-medium text-gray-900 dark:text-slate-100">{movement.productName}</td>
                  <td className="px-3 sm:px-6 py-3 text-sm">
                    <span className={`px-2 py-1 rounded-full text-xs font-medium whitespace-nowrap ${
                      movement.type === 'STOCK_IN'
                        ? 'bg-green-100 text-green-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                        : movement.type === 'ADJUSTMENT'
                        ? 'bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300'
                        : movement.type === 'TRANSFER'
                        ? 'bg-purple-100 text-purple-700 dark:bg-purple-500/15 dark:text-purple-300'
                        : 'bg-red-100 text-red-700 dark:bg-rose-500/15 dark:text-rose-300'
                    }`}>
                      {movement.type === 'STOCK_IN' ? 'Stock In'
                        : movement.type === 'STOCK_OUT' ? 'Stock Out'
                        : movement.type === 'ADJUSTMENT' ? 'Adj.'
                        : movement.type === 'TRANSFER' ? 'Transfer'
                        : movement.type}
                    </span>
                  </td>
                  <td className="px-3 sm:px-6 py-3 text-sm text-gray-900 dark:text-slate-100 font-medium">{movement.quantity}</td>
                  <td className="hidden sm:table-cell px-3 sm:px-6 py-3 text-sm text-gray-600 dark:text-slate-400">{movement.warehouseName || 'Main Warehouse'}</td>
                  <td className="hidden sm:table-cell px-3 sm:px-6 py-3 text-sm text-gray-500 dark:text-slate-400">
                    {new Date(movement.createdAt).toLocaleDateString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {data.recentMovements.length === 0 && (
        <div className="text-center py-8 text-gray-500 dark:text-slate-400">
          No recent stock movements found.
        </div>
      )}
    </div>
  );
};

export default Dashboard;
