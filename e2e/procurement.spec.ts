import fs from 'node:fs';
import { test, expect, type APIRequestContext } from '@playwright/test';

const ORIGIN = process.env.E2E_BASE_URL || 'http://127.0.0.1:3000';
const headers = () => ({ Origin: ORIGIN, 'x-erp-csrf': fs.readFileSync('playwright/.auth/csrf.txt', 'utf8').trim() });

test.describe('Procurement chain MREQ -> PR -> RFQ -> Quotation -> PO', () => {
  test('converts a requisition through to an approved-source purchase order', async ({ page }) => {
    const request: APIRequestContext = page.request;
    const marker = `QA-E2E-PROC-${Date.now()}`;
    const ids: Record<string, string> = {};

    const adminSql = async (query: string) => {
      const res = await fetch('https://api.supabase.com/v1/projects/istsylxeyaslswkfbbwp/database/query', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + process.env.SUPABASE_ACCESS_TOKEN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ query }),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    };
    const post = async (url: string, data: unknown) => {
      const res = await request.post(url, { headers: headers(), data });
      return { status: res.status(), body: await res.json().catch(() => ({})) };
    };

    try {
      const products = await request.get('/api/products').then((r) => r.json());
      const suppliers = await request.get('/api/suppliers').then((r) => r.json());
      const productId = (Array.isArray(products) ? products : products.rows ?? [])[0]?.id;
      const supplierId = (Array.isArray(suppliers) ? suppliers : suppliers.rows ?? [])[0]?.id;
      const projects = await request.get('/api/projects/context').then((r) => r.json());
      const warehouses = await request.get('/api/warehouses').then((r) => r.json());
      const projectId = projects.projects?.find((p: { status: string }) => p.status === 'ACTIVE')?.id;
      const warehouseId = (Array.isArray(warehouses) ? warehouses : warehouses.rows ?? []).find((w: { projectId: string; shared: number; status: string }) =>
        w.status === 'ACTIVE' && (w.projectId === projectId || Number(w.shared) === 1))?.id;
      test.skip(!productId || !supplierId || !projectId || !warehouseId, 'test masters missing');

      const mreq = await post('/api/mreq', { purpose: marker, items: [{ productId, requestedQty: 4 }] });
      expect(mreq.status, JSON.stringify(mreq.body)).toBe(201);
      ids.mreq = mreq.body.id;
      const mreqDetail = await request.get(`/api/mreq/${ids.mreq}`).then((r) => r.json());

      const pr = await post('/api/pr', {
        projectSite: 'QA site', projectId,
        items: [{ productId, requestedQty: 4, estimatedRate: 10, mreqId: ids.mreq, mreqItemId: mreqDetail.items[0].id }],
      });
      expect(pr.status, JSON.stringify(pr.body)).toBe(201);
      ids.pr = pr.body.id;

      const rfq = await post('/api/rfqs', { prId: ids.pr, title: marker });
      expect(rfq.status, JSON.stringify(rfq.body)).toBe(201);
      ids.rfq = rfq.body.id;
      const submitRfq = await post(`/api/rfqs/${ids.rfq}`, { action: 'submit' });
      expect(submitRfq.status, JSON.stringify(submitRfq.body)).toBe(200);
      const rfqDetail = await request.get(`/api/rfqs/${ids.rfq}`).then((r) => r.json());

      const qtn = await post('/api/quotations', {
        rfqId: ids.rfq,
        supplierId,
        items: [{ rfqItemId: rfqDetail.items[0].id, productId, quantity: 4, rate: 10, taxPercent: 18 }],
      });
      expect(qtn.status, JSON.stringify(qtn.body)).toBe(201);
      ids.qtn = qtn.body.id;
      expect(Number(qtn.body.totalAmount)).toBeCloseTo(47.2, 2);
      const submitQtn = await post(`/api/quotations/${ids.qtn}`, { action: 'submit' });
      expect(submitQtn.status, JSON.stringify(submitQtn.body)).toBe(200);

      const po = await post('/api/po', { supplierId, quotationId: ids.qtn, projectId, warehouseId });
      expect(po.status, JSON.stringify(po.body)).toBe(201);
      ids.po = po.body.id;
      const poDetail = await request.get(`/api/po/${ids.po}`).then((r) => r.json());
      expect(poDetail.quotationId).toBe(ids.qtn);
      expect(poDetail.rfqId).toBe(ids.rfq);
      expect(poDetail.items[0].quotationItemId).toBeTruthy();

      // The same quotation cannot be converted twice beyond its remaining quantity.
      const duplicate = await post('/api/po', { supplierId, quotationId: ids.qtn, projectId, warehouseId });
      expect(duplicate.status, JSON.stringify(duplicate.body)).toBe(409);
    } finally {
      const s = process.env.QA_TENANT_SCHEMA || 'erp_tenant_acme_5ocv0_6c5bc454';
      if (ids.po) {
        await adminSql(`delete from ${s}.purchase_order_items where "poId"='${ids.po}'`).catch(() => {});
        await adminSql(`delete from ${s}.purchase_orders where id='${ids.po}'`).catch(() => {});
      }
      if (ids.qtn) {
        await adminSql(`delete from ${s}.quotation_items where "quotationId"='${ids.qtn}'`).catch(() => {});
        await adminSql(`delete from ${s}.supplier_quotations where id='${ids.qtn}'`).catch(() => {});
      }
      if (ids.rfq) {
        await adminSql(`delete from ${s}.approval_steps where "requestId" in (select id from ${s}.approval_requests where "docType"='RFQ' and "docId"='${ids.rfq}')`).catch(() => {});
        await adminSql(`delete from ${s}.approval_requests where "docType"='RFQ' and "docId"='${ids.rfq}'`).catch(() => {});
        await adminSql(`delete from ${s}.rfq_items where "rfqId"='${ids.rfq}'`).catch(() => {});
        await adminSql(`delete from ${s}.rfqs where id='${ids.rfq}'`).catch(() => {});
      }
      if (ids.pr) {
        await adminSql(`delete from ${s}.purchase_requisition_items where "prId"='${ids.pr}'`).catch(() => {});
        await adminSql(`delete from ${s}.purchase_requisitions where id='${ids.pr}'`).catch(() => {});
      }
      if (ids.mreq) {
        await adminSql(`delete from ${s}.mreq_items where "mreqId"='${ids.mreq}'`).catch(() => {});
        await adminSql(`delete from ${s}.mreq_requests where id='${ids.mreq}'`).catch(() => {});
      }
    }
  });
});
