import {owner,call,company,read} from './control-client.mjs'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {operator,local} from '../scripts/vault.mjs'
import mysql from 'mysql2/promise'
const db=await operator('medhavya_erp_platform_qa')
const [[a,b]]=await db.query("select c.id,r.namespace,c.code from registry r join companies c on c.id=r.companyId where c.code in ('ALPHA','BETA') order by code")
const admin=await owner(),alpha=await company('ALPHA'),beta=await company('BETA')
let passed=0
function check(label,result){assert(result,label);console.log('PASS',label);passed++}
async function expect(s,p,status=200,body,extra){
 const result=await call(s,p,body,extra)
 if(result.status!==status)console.error(p,result.status,result.data.error)
 check((body?.action||'')+' '+p+' '+status,result.status===status)
 return result.data
}
const companyUrl='/api/platform/companies/'+a.id
const write=(tab,action,rest={},status=200)=>expect(admin,companyUrl+'/'+tab,status,{action,reason:'Synthetic regression',confirm:'ALPHA',...rest})
try{
 check('MFA pending denied and replay blocked, two tenant logins',alpha.status===200&&beta.status===200)
 for(const p of ['dashboard','companies','registrations','suspended','archived','modules','access','plans','subscriptions','billing','support','demos','enquiries','website','branding','content','settings','audit','backups','health','profile','password'])await expect(admin,'/api/platform/'+p)
 await expect(alpha,'/api/platform/dashboard',401)
 await expect(admin,'/api/users',401)
 await expect(alpha,'/api/users',403,undefined,{'x-user-id':'usr_superadmin'})
 await expect(alpha,'/api/masters/brands',403,{name:'Fake'},{'x-erp-csrf':''})
 await expect(alpha,'/api/masters/brands',403,{name:'Fake'},{origin:'https://invalid.test'})
 await expect(alpha,'/api/users',403,{email:'owner@example.test',role:'ADMIN',name:'Forgery',password:randomUUID()})
 await expect(alpha,'/api/files/mrn/unknown/fake.pdf',404)
 const userList=await expect(alpha,'/api/users')
 check('No hashes or platform identity',userList.users.every(u=>!u.password&&u.id!=='usr_superadmin'))
 await expect(admin,companyUrl+'/dashboard',403,{action:'approve'})
 const mixed={cookie:alpha.cookie+'; '+admin.cookie}
 check('Concurrent audiences',(await expect(mixed,'/api/auth/me')).company.code==='ALPHA'&&(await expect(mixed,'/api/platform/profile')).actor.email==='owner@example.test')
 const results=await Promise.all([a,b,a,b].map(x=>call(admin,'/api/platform/companies/'+x.id+'/dashboard')))
 check('Rapid A/B scoped metrics',results.every((r,i)=>r.status===200&&r.data.company.code===(i%2?'BETA':'ALPHA')&&!('price' in r.data.summary)))
 const name='QA-'+randomUUID()
 await expect(alpha,'/api/masters/brands',201,{name})
 check('Private brand',!(await expect(beta,'/api/masters/brands')).some(x=>x.name===name))
 for(const [database,target] of [['erp_tenant_'+a.namespace,'erp_tenant_'+b.namespace],['erp_tenant_'+b.namespace,'medhavya_erp_platform_qa'],['medhavya_erp_platform_qa','erp_tenant_'+a.namespace]]){
  const {user,password}=read(database)
  const conn=await mysql.createConnection({...local,database,user,password})
  await assert.rejects(conn.query('select * from ??.companies limit 1',[target]),e=>e.code==='ER_TABLEACCESS_DENIED_ERROR')
  await conn.end()
  check('Database grants deny other schema',true)
 }
 await write('modules','override',{key:'ocr',mode:'disable'})
 await expect(alpha,'/api/ocr/stats',403)
 await expect(alpha,'/ocr',403)
 await expect(beta,'/api/ocr/stats')
 await write('modules','override',{key:'ocr',mode:'inherit'})
 await expect(alpha,'/api/ocr/stats')
 await write('modules','override',{key:'po',mode:'disable'},409)
 await write('modules','override',{key:'inventory',mode:'disable'},403)
 const ticket=await expect(alpha,'/api/support/tickets',201,{subject:name,description:'Synthetic ticket',category:'Technical',priority:'NORMAL'})
 await expect(beta,'/api/support/tickets',404,{ticket:ticket.id,description:'Wrong company'})
 await expect(admin,'/api/platform/support',200,{action:'note',reason:'QA',target:ticket.id,body:'Private '+name})
 check('Internal note excluded',!JSON.stringify(await expect(alpha,'/api/support/tickets')).includes('Private '+name))
 await expect(admin,'/api/platform/website',400,{action:'save',reason:'QA',target:'hero.description',body:'<script>'})
 await expect(admin,'/api/platform/website',200,{action:'save',reason:'QA',target:'hero.description',body:name})
 const hero=(await expect(admin,'/api/platform/website')).rows.find(x=>x.contentKey==='hero.description')
 await expect(admin,'/api/platform/website',200,{action:'publishContent',target:'hero.description',version:hero.draft.id,reason:'QA'})
 check('Public content synchronized',(await expect(null,'/api/public/content')).content['hero.description']===name)
 await write('security','suspend')
 await expect(alpha,'/api/users',401)
 await expect(beta,'/api/users')
 await write('security','reactivate')
 await expect(alpha,'/api/users',401)
 check('Fresh tenant access restored',(await company('ALPHA')).status===200)
 console.log('PASS TOTAL',passed)
}finally{await db.end()}
