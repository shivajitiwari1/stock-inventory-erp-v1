import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import pg from 'pg';
import bcrypt from 'bcryptjs';
import assert from 'node:assert/strict';

const read = name => readFileSync(name, 'utf8');
const settings = parseEnv(read('.env.local'));
const input = new URL(settings.DATABASE_URL);
assert.equal(input.hostname, 'localhost');
assert.equal(input.port, '5432');
assert.equal(input.protocol, 'postgresql:');
assert.equal(input.pathname, '/stock_inventory_erp_test');
const name = 'erp_resume_test_20270102';
const config = { host: '127.0.0.1', port: 5432, user: decodeURIComponent(input.username),
  password: decodeURIComponent(input.password), ssl: false, connectionTimeoutMillis: 5000 };
export const baseURL = 'http://127.0.0.1:3271';
export const db = async (database = name) => {
  const c = new pg.Client({ ...config, database });
  await c.connect();
  const {rows:[row]} = await c.query('select current_database() as db, inet_server_addr() as host');
  assert.deepEqual(row, {db:database,host:'127.0.0.1'});
  return c;
};
export const password = settings.QA_COMPANY_ADMIN_PASSWORD;
assert.ok(password);
input.pathname = '/' + name;
input.hostname = config.host;
input.search = '';
const env = { ...process.env, ...Object.fromEntries(Object.keys(parseEnv(read('.env'))).map(k=>[k,''])),
  DATABASE_URL: input.href, MIGRATION_DATABASE_URL:input.href, DB_NAME:name, DB_HOST:config.host,
  ERP_QA:'1', ALLOW_TEST_DB:'1', DB_SSL:'disable', NODE_ENV:'development',
  APP_URL:baseURL, E2E_BASE_URL:baseURL, NEXT_TELEMETRY_DISABLED:'1', CRON_SECRET:'local-qa-cron', SUPABASE_URL:'http://127.0.0.1:3272', SUPABASE_SECRET_KEY:'local-qa-storage', SUPABASE_DOCUMENTS_BUCKET:'qa', SESSION_SECRET:randomBytes(32).toString('hex') };

async function init() {
  const admin = await db('stock_inventory_erp_test');
  try {
    const {rowCount} = await admin.query('select 1 from pg_database where datname=$1',[name]);
    if (!rowCount) await admin.query('CREATE DATABASE '+name+' TEMPLATE template0');
  } finally { await admin.end(); }
  const c = await db();
  const q = (sql, params) => c.query(sql, params);
  try {
    assert.equal((await q("select 1 from pg_namespace where nspname !~ '^(pg_|public$|information_schema$)'")).rowCount,0,'Refusing to reuse populated database');
    await q('BEGIN');
    await q('create schema extensions; create schema platform; create extension citext with schema extensions');
    await q(read('database/postgres/compat.sql'));
    await q('set local search_path to platform,compat,extensions,public');
    await q(read('database/postgres/platform.sql'));
    await q('create table platform.rate_limits (bucket text primary key, count integer not null default 0, "resetAt" timestamp not null)');
    const modules='dashboard masters users backup support notifications approvals warehouses inventory suppliers mreq pr rfq po grn mrn gate-entry quality mis mrtn transfers adjustments counts purchase-returns invoices dmr reports ocr'.split(' ');
    const hash = await bcrypt.hash(password,10);
    for (const co of ['qaone','qatwo']) {
      const company = `insert into companies(id,code,name,state,gstin) values ('${co}','${co}','QA ${co}','Maharashtra','27ABCDE1234F1Z5')`;
      await q('set local search_path to platform,compat,extensions,public');
      await q(company);
      await q(`insert into registry("companyId",namespace,provisioning,"schemaVersion") values ('${co}','${co}','READY',23)`);
      await q(`insert into subscriptions(id,"companyId",terms) values ($1,$1,$2)`,[co,JSON.stringify({modulesJson:JSON.stringify(co==='qatwo'?modules.filter(x=>x!=='dmr'):modules),userLimit:10,warehouseLimit:4,projectLimit:5,storageLimitMb:50,ocrPageLimit:50})]);
      await q(`create schema erp_tenant_${co}; set local search_path to erp_tenant_${co},compat,extensions,public`);
      await q(read('database/postgres/tenant.sql'));
      await q(read('database/tenant/0070_inventory_ops_classification.sql'));
      await q(read('database/tenant/0072_project_reference_fks.sql'));
      await q(company);
      await q(`insert into tenant_marker values ('${co}','${co}',23)`);
      for(const who of ['maker','checker','viewer']){
        const role = who==='viewer'?'STAFF':'ADMIN';
        await q(`insert into users(id,name,email,password,role,"companyId","createdAt","updatedAt",permissions)
          values($1,$1,$2,$3,$4,$5,now()::text,now()::text,'{}')`,[who,who+'@'+co+'.invalid',hash,role,co]);
        await q(`insert into company_memberships(id,"companyId","userId",role,"isCompanyAdmin") values ($1,$2,$1,$3,$4)`,[who,co,role,Number(role==='ADMIN')]);
      }
      await q(`
        insert into projects(id,"companyId",code,name,"isDefault") values ('site','${co}','SITE','QA Site',1),('north','${co}','NORTH','QA North',0);
        insert into warehouses(id,"companyId","projectId",name,capacity,"createdAt","updatedAt") values ('store','${co}','site','QA Store',5000,now()::text,now()::text),('depot','${co}','site','QA Depot',5000,now()::text,now()::text);
        insert into contractors(id,"companyId",name,status,"createdAt","updatedAt") values ('builder','${co}','QA Builder','ACTIVE',now()::text,now()::text);
        insert into suppliers(id,"companyId",name,state,"gstNo","createdAt") values ('vendor','${co}','QA Vendor','Maharashtra','27ABCDE1234F1Z5',now()::text),('second','${co}','QA Second','Karnataka','29ABCDE1234F1Z5',now()::text);
        insert into tax_rates(id,"companyId",code,name,"ratePercent","cgstPercent","sgstPercent","igstPercent") values ('gst18','${co}','G18','QA GST',18,9,9,18);
        insert into products(id,"companyId",name,sku,price,"createdAt","updatedAt") values ('bolt','${co}','QA Bolt','BOLT',100,now()::text,now()::text);
        insert into inventory(id,"companyId","productId","warehouseId","totalQuantity","availableQuantity","lastUpdated") values ('opening','${co}','bolt','store',100,100,now()::text);
        insert into stock_ledger(id,"companyId","productId","warehouseId","qtyDelta","unitCost","sourceType","sourceId","projectId") values ('opening','${co}','bolt','store',100,100,'OPENING','opening','site');
      `);
    }
    await q('commit');
    console.log('New synthetic QA fixture ready',name);
  } finally { await c.end(); }
}
if (process.argv[1]?.endsWith('local.mjs')) {
  const guard = spawnSync(process.execPath,['scripts/verify-test-db-isolation.mjs'],{env,stdio:'inherit'});
  assert.equal(guard.status,0);
  if(process.argv[2]==='init') await init();
  if(process.argv[2]==='serve'){
    const c = await db();
    await c.query('select * from erp_tenant_qaone.tenant_marker');
    await c.end();
    const result=spawnSync(process.execPath,['node_modules/next/dist/bin/next','dev','-H','127.0.0.1','-p','3271'],{env,stdio:'inherit'});
    process.exitCode=result.status??1;
  }
}
