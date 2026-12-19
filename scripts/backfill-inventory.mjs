import https from 'https';

const ACCOUNT_ID = process.env.CLOUDFLARE_ACCOUNT_ID;
const DATABASE_ID = process.env.CLOUDFLARE_D1_DATABASE_ID;
const API_TOKEN = process.env.CLOUDFLARE_API_TOKEN;
if (!ACCOUNT_ID || !DATABASE_ID || !API_TOKEN) {
  console.error('Missing env vars: CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_D1_DATABASE_ID, CLOUDFLARE_API_TOKEN');
  process.exit(1);
}

const agent = new https.Agent({ rejectUnauthorized: false });

async function d1Query(sql, params = []) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({ sql, params });
    const req = https.request({
      hostname: 'api.cloudflare.com',
      path: `/client/v4/accounts/${ACCOUNT_ID}/d1/database/${DATABASE_ID}/query`,
      method: 'POST',
      headers: {
        Authorization: `Bearer ${API_TOKEN}`,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
      },
      agent,
    }, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        const d = JSON.parse(data);
        if (!d.success) reject(new Error(d.errors?.[0]?.message || 'D1 error'));
        else resolve(d.result?.[0]?.results || []);
      });
    });
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

async function main() {
  const products = await d1Query('SELECT id FROM products');
  const warehouses = await d1Query("SELECT id FROM warehouses WHERE status = 'ACTIVE'");

  console.log(`Found ${products.length} products and ${warehouses.length} active warehouses`);

  let created = 0;
  let skipped = 0;
  const now = new Date().toISOString();

  for (const product of products) {
    for (const warehouse of warehouses) {
      const existing = await d1Query(
        'SELECT id FROM inventory WHERE productId = ? AND warehouseId = ?',
        [product.id, warehouse.id]
      );
      if (existing.length > 0) {
        skipped++;
        continue;
      }
      const invId = Date.now().toString() + Math.random().toString(36).slice(2);
      await d1Query(
        `INSERT INTO inventory (id, productId, warehouseId, totalQuantity, availableQuantity, reservedQuantity, damagedQuantity, lostQuantity, lastUpdated)
         VALUES (?, ?, ?, 0, 0, 0, 0, 0, ?)`,
        [invId, product.id, warehouse.id, now]
      );
      created++;
    }
  }

  console.log(`\n✅ Done. Created ${created} inventory records, skipped ${skipped} existing.`);
}

main().catch(e => { console.error('❌', e.message); process.exit(1); });
