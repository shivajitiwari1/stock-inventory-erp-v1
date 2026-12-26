import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, parsePagination } from '@/lib/rbac';
import { postStockEvent } from '@/services/stockService';
import { asString, asId, asNonNegativeNumber, asPositiveNumber, asDateString } from '@/lib/validation';
import { validateInventoryClassification, resolveEffectiveProjectId, getWeightedAvgCost, applyInventoryClassificationColumns } from '@/lib/inventoryClassification';

async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'stock-issues', 'view');
    const sp = request.nextUrl.searchParams;
    const { page, pageSize, offset } = parsePagination(sp);
    const conditions: string[] = ['si.companyId = ?'];
    const params: (string | number)[] = [user.companyId];

    const status = asString(sp.get('status'), 20);
    if (status) { conditions.push('si.status = ?'); params.push(status); }
    const productId = asId(sp.get('productId'));
    if (productId) { conditions.push('si.productId = ?'); params.push(productId); }
    const warehouseId = asId(sp.get('warehouseId'));
    if (warehouseId) { conditions.push('si.warehouseId = ?'); params.push(warehouseId); }
    const projectId = asId(sp.get('projectId'));
    if (projectId) { conditions.push('si.projectId = ?'); params.push(projectId); }
    const search = asString(sp.get('search'), 100);
    if (search) {
      conditions.push('(si.productName LIKE ? OR si.contractorName LIKE ? OR si.id LIKE ?)');
      const pattern = `%${search}%`;
      params.push(pattern, pattern, pattern);
    }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const [{ total }] = await d1Query<{ total: number }>(
      `SELECT COUNT(*) AS total FROM stock_issues si ${where}`, params
    );
    const rows = await d1Query(
      `SELECT si.id, si.productId, si.productName, si.unit, si.warehouseId, si.contractorId,
              si.contractorName, si.quantity, si.returnedQty, si.purpose, si.issuedBy, si.status,
              si.notes, si.issueDate, si.createdAt, si.updatedAt, si.projectId,
              p.name AS productNameLookup, p.sku, p.unitType,
              w.name AS warehouseName, pr.name AS projectName
       FROM stock_issues si
       LEFT JOIN products p ON p.id = si.productId AND p.companyId = si.companyId
       LEFT JOIN warehouses w ON w.id = si.warehouseId AND w.companyId = si.companyId
       LEFT JOIN projects pr ON pr.id = si.projectId AND pr.companyId = si.companyId
       ${where}
       ORDER BY si.createdAt DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset]
    );
    return NextResponse.json({ rows, total, page, pageSize });
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

async function runPOST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'stock-issues', 'add');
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
    const projectId = asId(body.projectId);
    // The UI posts the Gate Pass field as `gatePass`; it is stored in `purpose`.
    const purpose = asString(body.gatePass ?? body.purpose, 500);
    const issuedBy = asString(body.issuedBy, 255);
    const notes = asString(body.notes, 1000);
    const issueDate = asDateString(body.issueDate);
    const binId = asId(body.binId);

    if (!productId || !warehouseId || !qty || !projectId || !issueDate) {
      return NextResponse.json({ error: 'Project, warehouse, product, issue date and positive quantity are required' }, { status: 400 });
    }
    if (!Number.isInteger(qty) || qty > 2147483647) {
      return NextResponse.json({ error: 'This material issue currently requires a whole-number quantity' }, { status: 400 });
    }
    if (!contractorId) {
      return NextResponse.json({ error: 'contractorId is required' }, { status: 400 });
    }
    if (returnedQty !== 0 || status !== 'Issued') {
      return NextResponse.json({ error: 'New material issues must be Issued with zero returned quantity. Use Material Return for returns.' }, { status: 400 });
    }

    const netOut = qty;

    const classification = await validateInventoryClassification(user.companyId, {
      projectId: asId(body.projectId),
      departmentId: asId(body.departmentId),
      workLocationId: asId(body.workLocationId),
      costCentreId: asId(body.costCentreId),
    });

    const row = await withTransaction(async (conn) => {
      // Validate product exists
      const [product] = await conn.query<RowDataPacket[]>(
        'SELECT id, name, unitType FROM products WHERE id = ? AND companyId = ?', 
        [productId, user.companyId]
      );
      if (!product.length) {
        throw Object.assign(new Error(`Product not found: ${productId}`), { status: 404 });
      }

      // Validate warehouse exists
      const [warehouse] = await conn.query<RowDataPacket[]>(
        'SELECT id, projectId, status, shared FROM warehouses WHERE id = ? AND companyId = ?', 
        [warehouseId, user.companyId]
      );
      if (!warehouse.length) {
        throw Object.assign(new Error(`Warehouse not found: ${warehouseId}`), { status: 404 });
      }

      const [projects] = await conn.query<RowDataPacket[]>(
        'SELECT id FROM projects WHERE id = ? AND companyId = ? AND status = ?', [projectId, user.companyId, 'ACTIVE']
      );
      if (!projects.length || warehouse[0].status !== 'ACTIVE' || String(warehouse[0].projectId ?? '') !== projectId || Number(warehouse[0].shared ?? 0) === 1) {
        throw Object.assign(new Error('Select an active warehouse assigned to the selected project. Shared warehouse issue allocation is not supported by this legacy issue route.'), { status: 400 });
      }
      const [contractor] = await conn.query<RowDataPacket[]>(
        'SELECT id, name FROM contractors WHERE id = ? AND companyId = ? AND status = ?', [contractorId, user.companyId, 'ACTIVE']
      );
      if (!contractor.length) throw Object.assign(new Error(`Contractor not found: ${contractorId}`), { status: 404 });

      // Project attribution: explicit project must match the active warehouse above.
      const issueProjectId = await resolveEffectiveProjectId(conn, user.companyId, warehouseId, classification.projectId);

      // Check available stock using authoritative inventory balance (not ledger).
      const [stock] = await conn.query<RowDataPacket[]>(
        `SELECT availableQuantity FROM inventory WHERE productId = ? AND warehouseId = ? AND companyId = ?`,
        [productId, warehouseId, user.companyId]
      );
      const availableQty = Number(stock[0]?.availableQuantity ?? 0);
      if (netOut > availableQty + 1e-9) {
        throw Object.assign(
          new Error(`Insufficient stock: available ${availableQty}, requested ${netOut}`), 
          { status: 409 }
        );
      }

      await conn.query(
        `INSERT INTO stock_issues
           (id, companyId, productId, productName, unit, warehouseId, contractorId, contractorName,
            quantity, returnedQty, purpose, issuedBy, status, notes, issueDate, createdAt, updatedAt, projectId)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id, user.companyId, productId, product[0].name, product[0].unitType || '',
          warehouseId, contractorId, contractor[0].name,
          qty, 0, purpose, issuedBy || user.name, status, notes, issueDate, now, now, projectId
        ]
      );

      await applyInventoryClassificationColumns(conn, 'stock_issues', id, user.companyId, {
        ...classification,
        projectId: issueProjectId,
      }, {
        // No unitCostSnapshot column exists; posting-time cost is recorded on
        // the stock ledger row by postStockEvent below.
        binId,
      });

      if (netOut > 0) {
        await postStockEvent(conn, {
          companyId: user.companyId,
          productId,
          warehouseId,
          bucket: 'AVAILABLE',
          qtyDelta: -netOut,
          unitCost: await getWeightedAvgCost(conn, user.companyId, productId),
          sourceType: 'MIS',
          sourceId: id,
          actorId: user.id,
          actorName: user.name,
          projectId: issueProjectId,
          binId,
          idempotencyScope: `MIS:${id}:ISSUE`,
        });
      }

      const [created] = await conn.query<RowDataPacket[]>('SELECT * FROM stock_issues WHERE id = ? AND companyId = ?', [id, user.companyId]);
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
