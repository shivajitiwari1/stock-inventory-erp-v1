import { login, rows,today } from './client.mjs';
import assert from 'node:assert/strict';
const a=await login(), b=await login('maker','qatwo'), staff=await login('viewer');
const item={productId:'bolt',warehouseId:'store'};
async function balance(){
 const [result]=await rows(`select "availableQuantity" as available, "availableQuantity"+"reservedQuantity"+"damagedQuantity"+"lostQuantity" as buckets, "totalQuantity" as total,
 (select sum("qtyDelta")::int from stock_ledger where "productId"='bolt' and "warehouseId"='store') ledger
 from inventory where "productId"='bolt' and "warehouseId"='store'`);
 console.log(result);assert.equal(result.buckets,result.total);assert.equal(result.total,result.ledger);
 return result.available;
}
const start=await balance();
const issue=async(quantity,expected)=>a('/stock-issues',{...item,quantity,projectId:'site',contractorId:'builder',issueDate:today},expected);
const ret=(issueId,quantity,status=201)=>a('/material-returns',{issueId,returnDate:today,items:[{...item,quantity}]},status);
try {
 await staff('/stock-issues',{...item,quantity:1},403);
 await b('/dmr',null,403);
 await issue(start+1,409);
 const {id}=await issue(40,201);
 assert.equal(await balance(),start-40);
 const list=await a('/stock-issues?pageSize=5&search='+id);
 assert.equal(list.rows[0].id,id);
 await b('/material-returns',{issueId:id,returnDate:today,items:[{...item,quantity:1}]},400);
 await ret(id,15);assert.equal(await balance(),start-25);
 await ret(id,26,409);assert.equal(await balance(),start-25);
 await ret(id,25);await ret(id,1,409);assert.equal(await balance(),start);
 const race=await issue(10,201);
 const results=await Promise.all([ret(race.id,10,null),ret(race.id,10,null)]);
 assert.deepEqual(results.map(r=>r.http).sort(),[201,409]);
 assert.equal(await balance(),start);
 console.log(await rows('select id,status,"returnedQty" from stock_issues where id in ($1,$2)',[id,race.id]));
} finally {await Promise.all([a.close(),b.close(),staff.close()])}
