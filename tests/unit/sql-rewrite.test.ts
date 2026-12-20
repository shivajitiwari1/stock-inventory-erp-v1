/**
 * Unit tests for the MySQL -> PostgreSQL SQL rewrite layer.
 * Run: npx ts-node --transpile-only --compiler-options {"module":"commonjs","moduleResolution":"node"} tests/unit/sql-rewrite.test.ts
 */
import { rewrite } from '../../lib/sql/rewrite';

let passed = 0;
let failed = 0;
function eq(name: string, input: string, params: unknown[], schema: string, expected: string) {
  const out = rewrite(input, params, schema).text;
  if (out === expected) { passed++; console.log(`PASS ${name}`); }
  else { failed++; console.log(`FAIL ${name}\n  expected: ${expected}\n  actual:   ${out}`); }
}
const T = 'erp_tenant_acme_1f03f6cb';
const P = 'platform';

eq('placeholders + tenant table + camelCase columns',
  'SELECT * FROM inventory WHERE id = ? AND companyId = ?', ['a', 'b'], T,
  'SELECT * FROM "erp_tenant_acme_1f03f6cb"."inventory" WHERE "id" = $1 AND "companyId" = $2');

eq('platform join with aliases',
  "select c.id,c.name from companies c join registry r on r.companyId=c.id where c.status='ACTIVE'", [], P,
  'select "c"."id","c"."name" from "platform"."companies" "c" join "platform"."registry" "r" on "r"."companyId"="c"."id" where "c"."status"=\'ACTIVE\'');

eq('compat function utc_timestamp',
  'select count(*) from sessions where expires>utc_timestamp()', [], P,
  'select count(*) from "platform"."sessions" where "expires">compat.utc_timestamp()');

eq('interval literal',
  'select * from subscriptions where expiresAt>utc_timestamp()+interval 30 day', [], P,
  'select * from "platform"."subscriptions" where "expiresAt">compat.utc_timestamp()+interval \'30 days\'');

eq('date_format with camelCase args',
  "select date_format(coalesce(paidAt,createdAt),'%Y-%m') period from payments", [], P,
  'select compat.date_format(coalesce("paidAt","createdAt"),\'%Y-%m\') "period" from "platform"."payments"');

eq('uuid() compat',
  'insert into company_modules(id,companyId,moduleKey,enabled) values(uuid(),?,?,1)', ['c', 'm'], T,
  'insert into "erp_tenant_acme_1f03f6cb"."company_modules"("id","companyId","moduleKey","enabled") values(compat.uuid(),$1,$2,1)');

eq('limit placeholder',
  'select id from products order by id limit ? offset ?', [25, 50], T,
  'select "id" from "erp_tenant_acme_1f03f6cb"."products" order by "id" limit $1 offset $2');

eq('mysql_if compat',
  "select sum(if(s.status='ACTIVE',s.pricePerMonth,0)) mrr from subscriptions s", [], P,
  'select sum(compat.mysql_if("s"."status"=\'ACTIVE\',"s"."pricePerMonth",0)) "mrr" from "platform"."subscriptions" "s"');

eq('question mark inside string literal untouched',
  "select * from users where name = '?' and id = ?", ['x'], T,
  'select * from "erp_tenant_acme_1f03f6cb"."users" where "name" = \'?\' and "id" = $1');

eq('CTE name is not schema-qualified',
  'with recent as (select * from sessions) select * from recent', [], P,
  'with "recent" as (select * from "platform"."sessions") select * from "recent"');

eq('double quoted MySQL string becomes single quoted',
  'SELECT COALESCE(SUM(pages),0) AS used FROM ocr_usage WHERE companyId = ? AND usageDate >= DATE_FORMAT(CURDATE(), "%Y-%m-01")', ['co'], T,
  'SELECT COALESCE(SUM("pages"),0) AS "used" FROM "erp_tenant_acme_1f03f6cb"."ocr_usage" WHERE "companyId" = $1 AND "usageDate" >= compat.date_format(compat.curdate(), \'%Y-%m-01\')');

eq('timestampadd unit keyword',
  'select timestampadd(month,?,utc_timestamp())', [1], P,
  "select compat.timestampadd('month',$1,compat.utc_timestamp())");

eq('on conflict manual clause',
  'insert into company_modules(id,companyId,moduleKey,enabled) values(?,?,?,?) on conflict (companyId,moduleKey) do update set enabled=excluded.enabled', ['a', 'b', 'c', 1], T,
  'insert into "erp_tenant_acme_1f03f6cb"."company_modules"("id","companyId","moduleKey","enabled") values($1,$2,$3,$4) on conflict ("companyId","moduleKey") do update set "enabled"=excluded."enabled"');

eq('for update',
  'select * from inventory where id=? for update', ['i'], T,
  'select * from "erp_tenant_acme_1f03f6cb"."inventory" where "id"=$1 for update');

eq('bare select untouched',
  'select 1', [], P,
  'select 1');

eq('count alias preserved',
  'select count(*) registered from companies', [], P,
  'select count(*) "registered" from "platform"."companies"');

eq('insert ignore becomes on conflict do nothing',
  'insert ignore into notifications(id,type) values(?,?)', ['n', 't'], T,
  'insert into "erp_tenant_acme_1f03f6cb"."notifications"("id","type") values($1,$2) ON CONFLICT DO NOTHING');

eq('identifier placeholder + array expansion',
  'insert into site_plans(id,??) values(?,?)', [['planKey', 'monthlyPrice'], 'p', 1], P,
  'insert into "platform"."site_plans"("id","planKey", "monthlyPrice") values($1,$2)');

eq('identifier placeholder after FROM is schema qualified',
  "select count(*) n from ?? where status='ACTIVE'", ['warehouses'], T,
  'select count(*) "n" from "erp_tenant_acme_1f03f6cb"."warehouses" where "status"=\'ACTIVE\'');

eq('MRN detail aliases and tenant-scoped warehouse/PO joins',
  'SELECT g.*, w.name AS warehouseName, p.docNo AS poDocNo FROM grn_receipts g LEFT JOIN warehouses w ON w.id = g.warehouseId AND w.companyId = g.companyId LEFT JOIN purchase_orders p ON p.id = g.poId AND p.companyId = g.companyId WHERE g.id = ? AND g.companyId = ?',
  ['grn', 'company'], T,
  'SELECT "g".*, "w"."name" AS "warehouseName", "p"."docNo" AS "poDocNo" FROM "erp_tenant_acme_1f03f6cb"."grn_receipts" "g" LEFT JOIN "erp_tenant_acme_1f03f6cb"."warehouses" "w" ON "w"."id" = "g"."warehouseId" AND "w"."companyId" = "g"."companyId" LEFT JOIN "erp_tenant_acme_1f03f6cb"."purchase_orders" "p" ON "p"."id" = "g"."poId" AND "p"."companyId" = "g"."companyId" WHERE "g"."id" = $1 AND "g"."companyId" = $2');

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
