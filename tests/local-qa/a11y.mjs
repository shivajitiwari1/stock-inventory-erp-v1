// axe serious/critical violations on representative pages, grouped by rule.
import {login,launch} from './client.mjs';
import {baseURL} from './local.mjs';
import AxeBuilder from '@axe-core/playwright';
const paths=(process.argv[2]||'login dashboard products suppliers pr rfq po grn supplier-invoices payables stock-issues material-return stock-transfers reservations work-orders labour-billing projects users reports dmr').split(' ');
const browser=await launch(),api=await login();const sum={};
try{const q=[...paths];await Promise.all([1,2,3].map(async()=>{while(q.length){const p=q.shift();
  const context=await browser.newContext({baseURL,...(p==='login'?{}:{storageState:await api.state()})});const page=await context.newPage();
  await page.goto('/'+p,{waitUntil:'domcontentloaded',timeout:60000});await page.locator('h1').first().waitFor({timeout:40000});await page.waitForTimeout(600);
  const {violations}=await new AxeBuilder({page}).analyze();
  for(const v of violations.filter(v=>['serious','critical'].includes(v.impact))){(sum[v.id]??={impact:v.impact,nodes:0,pages:[],eg:v.nodes[0].html.slice(0,170)}).nodes+=v.nodes.length;sum[v.id].pages.push(p)}
  await context.close()}}))}finally{await browser.close();await api.close()}
for(const [k,v] of Object.entries(sum))console.log(v.impact,k,v.nodes,v.pages.length+' pages',v.pages.join(','),'\n   ',v.eg);
if(!Object.keys(sum).length)console.log('no serious or critical violations');
