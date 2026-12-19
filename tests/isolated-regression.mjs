// Run legacy assertions with the current tenancy contract, only on QA BETA.
import fs from 'node:fs'
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {operator} from '../scripts/vault.mjs'
import {company,call} from './control-client.mjs'
const registry=await operator('medhavya_erp_platform_qa')
const [[r]]=await registry.query("select companyId,namespace from registry join companies on companies.id=companyId where code='BETA'")
await registry.end()
assert.match(r.companyId,/^co_[a-f0-9]{24}$/)
assert.match(r.namespace,/^[a-f0-9]{16}$/)
const name='erp_tenant_'+r.namespace
const tenant=await operator(name)
const [[mark]]=await tenant.query('select * from tenant_marker')
assert.equal(mark.tenant,r.companyId)
const [[wh]]=await tenant.query('select id from warehouses order by createdAt limit 1')
await tenant.end()
assert.equal((await call(await company('BETA'),'/api/auth/me')).data.company.id,r.companyId)
assert.match(wh.id,/^[a-z0-9_-]+$/i)
for(const suite of ['stock-concurrency','procurement-flow','material-flow','rfq-adjustment-flow']){
 const engine=suite==='stock-concurrency'
 const path=engine?'concurrency/'+suite+'.ts':'integration/'+suite+'.mjs'
 const original=fs.readFileSync('tests/'+path,'utf8')
 const body=original.replaceAll('company_medhavya',r.companyId).replaceAll('wh_main',wh.id)
 .replaceAll('../../services/','../services/').replaceAll('../../lib/','../lib/')
 .replace("from '../helpers/db.mjs'","from '../tests/helpers/db.mjs'")
 .replace('127.0.0.1:3000','127.0.0.1:3107')
 .replace(/INSERT INTO (users|products|suppliers) \(id, name,([^;]+?)VALUES \(\?,/g,"INSERT INTO $1 (id, companyId, name,$2VALUES (?, '"+r.companyId+"',")
 .replaceAll('company_memberships (id, companyId, userId, role, permissions, status)','company_memberships (id, companyId, userId, role, permissions, status,isCompanyAdmin)')
 .replaceAll("'ADMIN', '{}', 'ACTIVE')","'ADMIN', '{}', 'ACTIVE',1)")
 .replace('async function login(email, password)',"const csrf=new Map();async function login(email, password)")
 .replace('{ email, password }',"{ email, password,companyCode:'BETA' }")
 .replace(/  (return |const cookies = )\(res.headers.getSetCookie[^;]+;[^\n]+/,line=>"  const key=(res.headers.getSetCookie?.()??[]).map(c=>c.split(';')[0]).join('; ');csrf.set(key,(await res.json()).csrf);"+(line.includes('const cookies')?'const cookies=key;':'return key;'))
 .replaceAll('cookie: cookies, Origin: base',"cookie: cookies,'x-erp-csrf':csrf.get(cookies), Origin: base")
 const temp='tmp/isolated-'+suite+(engine?'.ts':'.mjs')
 fs.writeFileSync(temp,"if(process.env.DB_NAME!=='"+name+"'||process.env.DB_HOST!=='127.0.0.1')throw Error('QA only');\n"+body)
 const args=engine?['node_modules/ts-node/dist/bin.js','--transpile-only','--compiler-options','{"module":"commonjs","moduleResolution":"node"}',temp]:[temp]
 const result=spawnSync(process.execPath,args,{env:{...process.env,DB_HOST:'127.0.0.1',DB_PORT:'3306',DB_USER:'root',DB_PASSWORD:process.env.MYSQL_ROOT_PASSWORD,DB_NAME:name},timeout:90000,encoding:'utf8',windowsHide:true})
 console.log(suite,'exit',result.status)
 console.log(result.stdout)
 if(result.status!==0){console.log(result.stderr.split('\n').slice(0,14).join('\n'));process.exitCode=1}
}

