// Printed documents and reports: readable on white paper, titled, no app controls, and long tables reach every page.
import {login,launch,browserPage,rows} from './client.mjs';
import assert from 'node:assert/strict';
const out=process.argv[2];const id=async t=>(await rows(`select id from ${t} order by id desc limit 1`))[0].id;
const pages=[[`/po/${await id('purchase_orders')}/invoice`,'po'],[`/grn/${await id('grn_receipts')}/mrn`,'mrn'],[`/stock-transfers/${await id('stock_transfers')}/gate-pass`,'gate-pass'],
 ...['dmr/reports','consumption/reports/cost-centre','consumption/reports/department','stock-valuation','purchase-reports','supplier-reports','gst-freight-reports'].map(u=>['/'+u,u.replaceAll('/','-')])];
const api=await login(),b=await launch();let bad=0;
const lum=c=>{const [r,g,bl]=c.match(/[\d.]+/g).map(Number);return (r*3+g*6+bl)/10};
try{await Promise.all([0,1].map(async k=>{const p=await browserPage(b,api,718);await p.emulateMedia({media:'print'});
 for(let i=k;i<pages.length;i+=2){const [u,n]=pages[i];await p.goto(u);const empty=n==='dmr-reports'; // no DMR entries in the test company: that page then shows a message, not a table
  await p.locator(empty?'main h1':'main table').first().waitFor({timeout:15000}).catch(async()=>{throw Error(u+' has no table: '+(await p.locator('main').innerText()).slice(0,200))});await p.evaluate(()=>document.documentElement.classList.add('dark'));await p.waitForTimeout(400);
  const r=await p.evaluate(()=>{const seen=e=>e.checkVisibility()&&e.getBoundingClientRect().height>0;const m=document.querySelector('main');
   return {ink:[...m.querySelectorAll('h1,td,th,p,span,b')].filter(seen).map(e=>getComputedStyle(e).color),controls:[...document.querySelectorAll('button,select,input,aside')].filter(seen).length,title:[...m.querySelectorAll('h1')].some(seen)&&m.innerText.includes('QA qaone'),wide:document.documentElement.scrollWidth-innerWidth,paper:getComputedStyle(document.body).backgroundColor}});
  if(out)await p.screenshot({path:`${out}/${n}.png`});
  const size=async()=>((await p.pdf({format:'A4',preferCSSPageSize:true})).toString('latin1').match(/\/Type\s*\/Page[^s]/g)||[]).length;
  const one=await size();await p.evaluate(()=>{const t=document.querySelector('main table tbody'),r=t?.rows[0];if(!r)return;for(let i=0;i<120;i++)t.append(r.cloneNode(true))});const long=await size();
  const ok=r.ink.every(c=>lum(c)<90)&&lum(r.paper)>240&&!r.controls&&r.title&&r.wide<=0&&one===1&&(empty||long>=3);
  console.log(ok?'ok':'FAIL',n,JSON.stringify({...r,ink:[...new Set(r.ink)]}),'pages',one,'long',long);if(!ok)bad++}
 await p.close()}))}finally{await b.close();await api.close()}
assert.equal(bad,0);
