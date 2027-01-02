import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query } from '@/lib/d1';
import { acquireExpensive, expensiveOpsAllowed, recordBlocked } from '@/lib/costProtection';

async function runGET(request: NextRequest) {
  // Cost protection: pause heavy exports under pressure and bound concurrency.
  const gate = await expensiveOpsAllowed();
  if (!gate.allowed) {
    recordBlocked('expensive');
    return NextResponse.json(
      { error: 'Report generation is temporarily restricted due to resource pressure. Try again later.' },
      { status: 503, headers: { 'Retry-After': '120' } }
    );
  }
  const release = await acquireExpensive('report');
  if (!release) {
    recordBlocked('expensive');
    return NextResponse.json({ error: 'Too many reports generating. Try again shortly.' }, { status: 429, headers: { 'Retry-After': '15' } });
  }

  try {
    const searchParams = request.nextUrl.searchParams;
    const reportType = searchParams.get('type') || 'stock';
    const warehouseId = searchParams.get('warehouseId');

    const [products, inventory, movements] = await Promise.all([
      d1Query('SELECT * FROM products'),
      d1Query('SELECT * FROM inventory'),
      d1Query('SELECT * FROM stock_movements ORDER BY createdAt DESC'),
    ]);

    let report: any = {};

    switch (reportType) {
      case 'stock':
        report = generateStockReport(products, inventory, warehouseId);
        break;
      case 'low-stock':
        report = generateLowStockReport(products, inventory, warehouseId);
        break;
      case 'valuation':
        report = generateValuationReport(products, inventory, warehouseId);
        break;
      case 'movement':
        report = generateMovementReport(movements, warehouseId);
        break;
      default:
        return NextResponse.json({ error: 'Unknown report type' }, { status: 400 });
    }

    return NextResponse.json(report);
  } catch (error) {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  } finally {
    release();
  }
}

function generateStockReport(products: any[], inventory: any[], warehouseId?: string | null) {
  const items = inventory.filter((inv: any) => !warehouseId || inv.warehouseId === warehouseId);

  const report = items.map((inv: any) => {
    const product = products.find((p) => p.id === inv.productId);
    return {
      productId: inv.productId,
      productName: product?.name || 'Unknown',
      sku: product?.sku || '',
      category: product?.category || '',
      totalQuantity: inv.totalQuantity,
      availableQuantity: inv.availableQuantity,
      reservedQuantity: inv.reservedQuantity,
      damagedQuantity: inv.damagedQuantity,
      lostQuantity: inv.lostQuantity,
      warehouseId: inv.warehouseId,
    };
  });

  return {
    reportType: 'STOCK_REPORT',
    generatedAt: new Date().toISOString(),
    totalItems: report.length,
    totalQuantity: report.reduce((sum, item) => sum + item.totalQuantity, 0),
    items: report,
  };
}

function generateLowStockReport(products: any[], inventory: any[], warehouseId?: string | null) {
  const items = inventory.filter((inv: any) => !warehouseId || inv.warehouseId === warehouseId);

  const report = items
    .map((inv: any) => {
      const product = products.find((p) => p.id === inv.productId);
      return {
        productId: inv.productId,
        productName: product?.name || 'Unknown',
        sku: product?.sku || '',
        category: product?.category || '',
        currentQuantity: inv.availableQuantity,
        minQuantity: product?.minQuantity || 0,
        status: inv.availableQuantity === 0 ? 'OUT_OF_STOCK' : inv.availableQuantity <= (product?.minQuantity || 0) ? 'LOW_STOCK' : 'OK',
        warehouseId: inv.warehouseId,
      };
    })
    .filter((item) => item.status !== 'OK');

  return {
    reportType: 'LOW_STOCK_REPORT',
    generatedAt: new Date().toISOString(),
    alertCount: report.length,
    items: report,
  };
}

function generateValuationReport(products: any[], inventory: any[], warehouseId?: string | null) {
  const items = inventory.filter((inv: any) => !warehouseId || inv.warehouseId === warehouseId);

  const report = items.map((inv: any) => {
    const product = products.find((p) => p.id === inv.productId);
    const value = (product?.price || 0) * inv.totalQuantity;

    return {
      productId: inv.productId,
      productName: product?.name || 'Unknown',
      sku: product?.sku || '',
      unitPrice: product?.price || 0,
      totalQuantity: inv.totalQuantity,
      totalValue: value,
      warehouseId: inv.warehouseId,
    };
  });

  const totalValue = report.reduce((sum, item) => sum + item.totalValue, 0);

  return {
    reportType: 'INVENTORY_VALUATION_REPORT',
    generatedAt: new Date().toISOString(),
    totalValue,
    itemCount: report.length,
    items: report,
  };
}

function generateMovementReport(movements: any[], warehouseId?: string | null) {
  const items = movements.filter((mov: any) => !warehouseId || mov.warehouseId === warehouseId);

  const summary = {
    totalIn: 0,
    totalOut: 0,
    totalAdjustments: 0,
    totalTransfers: 0,
  };

  // Movement types are the stock engine's source types; the first name in each
  // list is the legacy one. Reservations only move stock between buckets.
  const kinds: [keyof typeof summary, string[]][] = [
    ['totalIn', ['STOCK_IN', 'OPENING', 'GRN', 'MRTN']],
    ['totalOut', ['STOCK_OUT', 'MIS', 'PURCHASE_RETURN', 'GRN-REV', 'RESERVATION_FULFILL']],
    ['totalAdjustments', ['ADJUSTMENT', 'COUNT', 'SCRAP']],
    ['totalTransfers', ['TRANSFER', 'STN-OUT']],
  ];
  items.forEach((mov: any) => {
    // Scrap writes a line for each bucket; count the quantity once.
    if (mov.type === 'SCRAP' && mov.reason !== 'AVAILABLE') return;
    const kind = kinds.find(([, types]) => types.includes(mov.type));
    if (kind) summary[kind[0]] += Math.abs(Number(mov.quantity));
  });

  return {
    reportType: 'MOVEMENT_REPORT',
    generatedAt: new Date().toISOString(),
    period: 'All Time',
    summary,
    itemCount: items.length,
    recentMovements: items.slice(0, 50),
  };
}

export const GET=tenantHandler(runGET)
