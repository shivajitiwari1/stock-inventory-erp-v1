import { d1Query } from '@/lib/d1';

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
  openPrs: number;
  pendingRfqs: number;
  invoiceApprovedTotal: number;
  pendingInvoices: number;
  openCounts: number;
  dmr: { lines: number; mrns: number; billTotal: number; entries: number; entryTotal: number };
}

export interface DashboardData {
  stats: DashboardStats;
  erp: DashboardErpStats;
  stockTrend: Array<{ date: string; quantity: number; product: string; warehouse: string }>;
  warehouseDistribution: Array<{ name: string; value: number }>;
  recentMovements: Array<any>;
  products: Array<any>;
}

/**
 * Dashboard data, strictly company-scoped.
 * Low and out-of-stock are counted per product across all warehouses, and a
 * product that was never stocked is out of stock.
 */
export const getDashboardData = async (companyId: string): Promise<DashboardData> => {
  // All six reads are independent - run them in parallel instead of paying
  // six sequential database round-trips on every dashboard load.
  const [products, inventory, movements, warehouses, erpRows, dmrRows] = await Promise.all([
    d1Query('SELECT * FROM products WHERE companyId = ?', [companyId]),
    d1Query('SELECT * FROM inventory WHERE companyId = ?', [companyId]),
    d1Query('SELECT * FROM stock_movements WHERE companyId = ? ORDER BY createdAt DESC LIMIT 100', [companyId]),
    d1Query('SELECT * FROM warehouses WHERE companyId = ?', [companyId]),
    d1Query<Record<string, unknown>>(
    `SELECT
       (SELECT COUNT(*) FROM approval_requests  WHERE companyId = ? AND status = 'PENDING')                             AS pendingApprovals,
       (SELECT COUNT(*) FROM purchase_orders    WHERE companyId = ? AND status IN ('ISSUED','PARTIAL_RECEIVED'))         AS openPurchaseOrders,
       (SELECT COUNT(*) FROM purchase_orders    WHERE companyId = ?)                                                    AS totalPurchaseOrders,
       (SELECT COUNT(*) FROM grn_receipts       WHERE companyId = ? AND status = 'POSTED')                              AS postedGrns,
       (SELECT COUNT(*) FROM grn_receipts       WHERE companyId = ?)                                                    AS totalGrns,
       (SELECT COUNT(*) FROM mreq_requests      WHERE companyId = ? AND status IN ('SUBMITTED','APPROVED'))              AS openMreqs,
       (SELECT COUNT(*) FROM purchase_requisitions WHERE companyId = ? AND status IN ('SUBMITTED','APPROVED'))           AS openPrs,
       (SELECT COUNT(*) FROM rfqs               WHERE companyId = ? AND status = 'SUBMITTED')                           AS pendingRfqs,
       (SELECT COUNT(*) FROM dmr_entries        WHERE companyId = ? AND status <> 'CANCELLED')                          AS dmrEntries,
       (SELECT COALESCE(SUM(totalAmount),0) FROM dmr_entries WHERE companyId = ? AND status <> 'CANCELLED')             AS dmrEntryTotal,
       (SELECT COALESCE(SUM(totalAmount),0) FROM supplier_invoices WHERE companyId = ? AND status IN ('APPROVED','PAID')) AS invoiceApprovedTotal,
       (SELECT COUNT(*) FROM supplier_invoices  WHERE companyId = ? AND status = 'SUBMITTED')                           AS pendingInvoices,
       (SELECT COUNT(*) FROM stock_counts       WHERE companyId = ? AND status IN ('COUNTING','SUBMITTED'))              AS openCounts`,
      Array(13).fill(companyId)
    ),
    d1Query<Record<string, unknown>>(
      `SELECT COUNT(*) AS lineCount, COUNT(DISTINCT r.legacyMrnNo) AS mrns, COALESCE(SUM(r.billAmount), 0) AS billTotal
       FROM dmr_import_rows r JOIN dmr_import_batches b ON b.id = r.batchId
       WHERE b.companyId = ?`,
      [companyId]
    ),
  ]);
  const erpRow = erpRows[0];
  const dmrRow = dmrRows[0];

  // Build indexes once rather than repeatedly scanning the full product or
  // warehouse list for every stock row. These maps live only for this request.
  const productById = new Map(products.map(p => [p.id, p]));
  const warehouseById = new Map(warehouses.map(w => [w.id, w]));
  const availableByWarehouse = new Map<string, number>();
  const availableByProduct = new Map<string, number>();
  for (const item of inventory) {
    availableByProduct.set(item.productId, (availableByProduct.get(item.productId) || 0) + (item.availableQuantity || 0));
    availableByWarehouse.set(item.warehouseId, (availableByWarehouse.get(item.warehouseId) || 0) + (item.availableQuantity || 0));
  }

  const totalStock = inventory.reduce((sum: number, item: any) => sum + (item.totalQuantity || 0), 0);
  const availableStock = inventory.reduce((sum: number, item: any) => sum + (item.availableQuantity || 0), 0);
  let lowStockCount = 0;
  let outOfStockCount = 0;
  for (const product of products) {
    const available = availableByProduct.get(product.id) || 0;
    if (available <= 0) outOfStockCount += 1;
    else if (available <= (product.minQuantity ?? 0)) lowStockCount += 1;
  }
  const totalTrackedItems = products.length;
  const healthyItems = Math.max(0, totalTrackedItems - lowStockCount - outOfStockCount);

  const warehouseDistributionMap = new Map<string, number>();
  for (const wh of warehouses) warehouseDistributionMap.set(wh.name, availableByWarehouse.get(wh.id) || 0);

  const warehouseDistribution = Array.from(warehouseDistributionMap.entries())
    .map(([name, value]) => ({ name, value: value as number }))
    .sort((a, b) => b.value - a.value);

  const stockTrend = [...inventory]
    .sort((a: any, b: any) => new Date(b.lastUpdated).getTime() - new Date(a.lastUpdated).getTime())
    .slice(0, 6)
    .map((item: any) => {
      const product = productById.get(item.productId);
      return {
        date: new Date(item.lastUpdated).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        quantity: item.availableQuantity,
        product: product?.name || 'Unknown',
        warehouse: warehouseById.get(item.warehouseId)?.name || 'Unknown',
      };
    });

  const recentMovements = movements
    .sort((a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 8)
    .map((movement: any) => {
      const product = productById.get(movement.productId);
      const warehouse = warehouseById.get(movement.warehouseId);
      return {
        ...movement,
        productName: product?.name || 'Unknown Product',
        sku: product?.sku || '',
        warehouseName: warehouse?.name || movement.warehouseId || 'Unknown Warehouse',
      };
    });

  return {
    stats: {
      totalStock,
      availableStock,
      lowStockCount,
      outOfStockCount,
      totalTrackedItems,
      healthyItems,
      lastUpdated: inventory.reduce((latest: string, item: any) => {
        const current = new Date(item.lastUpdated).toISOString();
        return current > latest ? current : latest;
      }, new Date(0).toISOString()),
    },
    erp: {
      pendingApprovals: Number(erpRow?.pendingApprovals ?? 0),
      openPurchaseOrders: Number(erpRow?.openPurchaseOrders ?? 0),
      totalPurchaseOrders: Number(erpRow?.totalPurchaseOrders ?? 0),
      postedGrns: Number(erpRow?.postedGrns ?? 0),
      totalGrns: Number(erpRow?.totalGrns ?? 0),
      openMreqs: Number(erpRow?.openMreqs ?? 0),
      openPrs: Number(erpRow?.openPrs ?? 0),
      pendingRfqs: Number(erpRow?.pendingRfqs ?? 0),
      invoiceApprovedTotal: Number(erpRow?.invoiceApprovedTotal ?? 0),
      pendingInvoices: Number(erpRow?.pendingInvoices ?? 0),
      openCounts: Number(erpRow?.openCounts ?? 0),
      dmr: {
        lines: Number(dmrRow?.lineCount ?? 0),
        mrns: Number(dmrRow?.mrns ?? 0),
        billTotal: Number(dmrRow?.billTotal ?? 0),
        entries: Number(erpRow?.dmrEntries ?? 0),
        entryTotal: Number(erpRow?.dmrEntryTotal ?? 0),
      },
    },
    stockTrend,
    warehouseDistribution,
    recentMovements,
    products,
  };
};
