import {tenantHandler} from '@/lib/tenantHandler';
import { stockIssueNetOut } from '@/lib/issueQuantity';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser } from '@/lib/rbac';
import { postStockEvent } from '@/services/stockService';
import { asString, asId, asNonNegativeNumber, asPositiveNumber } from '@/lib/validation';

async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const rows = await d1Query('SELECT * FROM stock_issues WHERE companyId = ? ORDER BY createdAt DESC', [user.companyId]);
    return NextResponse.json(rows);
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

async function runPOST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const body = await request.json();
    const now = new Date().toISOString();
    const dateStr = now.slice(0, 10).replace(/-/g, '');
    const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
    const id = `MI-${dateStr}-${suffix}`;
    
    // Validate required fields
    const productId = asId(body.productId);
    const warehouseId = asId(body.warehouseId);
    const qty = asPositiveNumber(body.quantity);
    const returnedQty = asNonNegativeNumber(body.returnedQty ?? 0);
    const status = asString(body.status || 'Issued', 20);
    const contractorId = body.contractorId ? asId(body.contractorId) : null;
    const contractorName = asString(body.contractorName, 255);
    const unit = asString(body.unit, 50);
    // The UI posts the Gate Pass field as `gatePass`; it is stored in `purpose`.
    const purpose = asString(body.gatePass ?? body.purpose, 500);
    const issuedBy = asString(body.issuedBy, 255);
    const notes = asString(body.notes, 1000);
    const issueDate = asString(body.issueDate, 10);

    if (!productId || !warehouseId || !qty) {
      return NextResponse.json({ error: 'productId, warehouseId, and positive quantity are required' }, { status: 400 });
    }
    if (!contractorId) {
      return NextResponse.json({ error: 'contractorId is required' }, { status: 400 });
    }
    if (returnedQty != null && returnedQty > qty) {
      return NextResponse.json({ error: 'returnedQty cannot exceed quantity' }, { status: 400 });
    }

    const netOut = stockIssueNetOut(status as string, qty, returnedQty ?? 0);

    const row = await withTransaction(async (conn) => {
      // Validate product exists
      const [product] = await conn.query<RowDataPacket[]>(
        'SELECT id, name, unitType FROM products WHERE id = ? AND companyId = ?', 
        [productId, user.companyId]
      );
      if (!product.length) {
        throw Object.assign(new Error('Product not found'), { status: 404 });
      }

      // Validate warehouse exists
      const [warehouse] = await conn.query<RowDataPacket[]>(
        'SELECT id FROM warehouses WHERE id = ? AND companyId = ?', 
        [warehouseId, user.companyId]
      );
      if (!warehouse.length) {
        throw Object.assign(new Error('Warehouse not found'), { status: 404 });
      }

      // Validate contractor if provided
      if (contractorId) {
        const [contractor] = await conn.query<RowDataPacket[]>(
          'SELECT id, name FROM contractors WHERE id = ? AND companyId = ?', 
          [contractorId, user.companyId]
        );
        if (!contractor.length) {
          throw Object.assign(new Error('Contractor not found'), { status: 404 });
        }
      }

      // Check available stock
      const [stock] = await conn.query<RowDataPacket[]>(
        `SELECT COALESCE(SUM(CASE WHEN bucket = 'AVAILABLE' THEN qtyDelta ELSE 0 END), 0) as available
         FROM stock_ledger 
         WHERE productId = ? AND warehouseId = ? AND companyId = ?`,
        [productId, warehouseId, user.companyId]
      );
      const availableQty = Number(stock[0]?.available ?? 0);
      if (netOut > availableQty + 1e-9) {
        throw Object.assign(
          new Error(`Insufficient stock: available ${availableQty}, requested ${netOut}`), 
          { status: 409 }
        );
      }

      await conn.query(
        `INSERT INTO stock_issues
           (id, companyId, productId, productName, unit, warehouseId, contractorId, contractorName,
            quantity, returnedQty, purpose, issuedBy, status, notes, issueDate, createdAt, updatedAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id, user.companyId, productId, product[0].name, unit || product[0].unitType || '',
          warehouseId, contractorId, contractorName,
          qty, returnedQty ?? 0, purpose, issuedBy, status, notes, issueDate, now, now
        ]
      );

      if (netOut > 0) {
        await postStockEvent(conn, {
          companyId: user.companyId,
          productId,
          warehouseId,
          bucket: 'AVAILABLE',
          qtyDelta: -netOut,
          sourceType: 'MIS',
          sourceId: id,
          actorId: user.id,
          actorName: user.name,
          idempotencyScope: `MIS:${id}:ISSUE`,
        });
      }

      const [created] = await conn.query<RowDataPacket[]>('SELECT * FROM stock_issues WHERE id = ?', [id]);
      return created[0];
    });

    return NextResponse.json(row, { status: 201 });
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    console.error('Stock issue creation error:', error);
    return NextResponse.json({ error: 'Failed to create stock issue' }, { status: 500 });
  }
}



export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
