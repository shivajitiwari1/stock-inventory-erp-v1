// Probes every API route: signed out, permission-less staff, and another tenant's admin using this tenant's ids.
import {readdirSync,readFileSync} from 'node:fs';
import {request} from 'playwright';
import {baseURL} from './local.mjs';
import {login,rows} from './client.mjs';
const routes=readdirSync('app/api',{recursive:true}).map(f=>String(f).replaceAll('\\','/')).filter(f=>f.endsWith('route.ts')).map(f=>({path:'/'+f.replace(/\/route\.ts$/,''),src:readFileSync('app/api/'+f,'utf8')}));
const open=/^\/(public\/|health|auth\/(login|logout|forgot-password|reset-password)|platform\/login)/;
const log=console.log;
const pool=async(items,fn,n=6)=>{const q=[...items];await Promise.all(Array.from({length:n},async()=>{while(q.length)await fn(q.shift())}))};
let bad=0;const flag=(...a)=>{bad++;log('CHECK',...a)};
const guest=await request.newContext({baseURL,extraHTTPHeaders:{origin:baseURL},maxRedirects:0,timeout:90000});
console.log=()=>{};
const viewer=await login('viewer'),other=await login('maker','qatwo'),owner=await login();
console.log=log;
let guestN=0;
await pool(routes,async({path,src})=>{
  const url='/api'+path.replace(/\[\.\.\.\w+\]/,'companies').replace(/\[\w+\]/g,'nonexistent');
  for(const method of ['GET','POST','PUT','PATCH','DELETE']){
    if(!new RegExp('export (const|async function) '+method+'\\b').test(src)||open.test(path))continue;
    const r=await guest.fetch(url,{method,data:method==='GET'?undefined:{}});guestN++;
    if(![401,403,404,405,410].includes(r.status()))flag('signed out',method,path,r.status(),(await r.text()).slice(0,90));
  }
});
log('signed-out requests',guestN);
const viewerOpen=[];
await pool(routes,async({path,src})=>{
  if(path.includes('[')||open.test(path)||!/export const GET|export async function GET/.test(src))return;
  const r=await viewer(path,undefined,0);
  if(r.http<400)viewerOpen.push(path);else if(r.http>=500)flag('viewer 5xx',path,r.http,r.error);
});
log('permission-less staff can read:',viewerOpen.sort().join(' '));
// ids owned by qaone that are never valid in qatwo
const tables={'pr':'purchase_requisitions','rfqs':'rfqs','quotations':'quotations','po':'purchase_orders','grn':'grn_receipts','supplier-invoices':'supplier_invoices','payables':'payables','work-orders':'work_orders','labour-bills':'labour_bills','contractor-bills':'contractor_bills','reservations':'stock_reservations','stock-transfers':'stock_transfers'};
let cross=0;
for(const [path,table] of Object.entries(tables)){
  const src=routes.find(r=>r.path==='/'+path+'/[id]')?.src;
  if(!src){log('no id route',path);continue}
  const [row]=await rows(`select id from ${table} limit 1`).catch(e=>(log(table,e.message),[]));
  if(!row){log('no fixture row',table);continue}
  for(const method of ['GET','PUT','POST','PATCH','DELETE']){
    if(!new RegExp('export const '+method+'\\b').test(src))continue;
    const r=await other('/'+path+'/'+row.id,method==='GET'?undefined:{action:'cancel',reason:'isolation probe'},0,method);cross++;
    if(r.http<400||r.http>=500)flag('cross tenant',method,path,r.http,JSON.stringify(r).slice(0,120));
    const v=await viewer('/'+path+'/'+row.id,method==='GET'?undefined:{action:'approve'},0,method);
    if(method!=='GET'&&v.http!==403)flag('viewer write',method,path,v.http,v.error);
  }
}
log('cross-tenant requests',cross,'flags',bad);
await Promise.all([guest.dispose(),viewer.close(),other.close(),owner.close()]);
process.exitCode=bad?1:0;
