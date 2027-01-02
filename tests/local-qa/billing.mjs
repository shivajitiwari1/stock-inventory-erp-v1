import {login,rows,today} from './client.mjs';
import assert from 'node:assert/strict';
const a=await login(), c=await login('checker');
const stamp=Date.now();
const put=(p,action,actor=c,status=200)=>actor(p,{action},status,'PUT');
try{
 const wo=await a('/work-orders',{woNo:'QA-'+stamp,contractorId:'builder',woDate:today,projectId:'site',items:[{description:'QA fitting',quantity:10,rate:100,uom:'PCS'}]},201);
 const path='/work-orders/'+wo.id;
 const doc=await a(path);assert.equal(Number(doc.boqTotal),1000);
 const measure=(measuredQuantity,status)=>a(path+'/measurements',{woItemId:doc.items[0].id,measuredQuantity,measuredOn:today},status);
 await measure(1,409);
 await put(path,'approve');await put(path,'start');
 await measure(6,201);await measure(5,400);
 const bill=await a('/contractor-bills',{woId:wo.id,billNo:'QA-'+stamp,billDate:today},201);
 assert.equal(Number(bill.netPayable),600);
 await a('/contractor-bills',{woId:wo.id,billNo:'QA-dup-'+stamp,billDate:today},409);
 await put('/contractor-bills/'+bill.id,'approve',a,403);
 await put('/contractor-bills/'+bill.id,'approve');
 await put(path,'cancel',c,409);
 const race=await Promise.all([measure(4,null),measure(4,null)]);
 assert.deepEqual(race.map(r=>r.http).sort(),[201,400]);
 assert.equal(Number((await a(path)).items[0].measuredQuantity),10);
 const labour=await a('/labour-bills',{contractorId:'builder',billDate:today,projectId:'site',items:[{workerName:'QA worker',workDescription:'Assembly',quantity:2,rate:250}],deductions:10},201);
 assert.equal(Number(labour.netPayable),490);
 const lp='/labour-bills/'+labour.id;
 await put(lp,'submit',a);await put(lp,'approve',a,403);await put(lp,'approve');
 const dues=await rows('select "sourceType","netPayable" from payables where "sourceId" in ($1,$2)',[bill.id,labour.id]);
 console.log(dues);assert.deepEqual(dues.map(x=>Number(x.netPayable)).sort(),[490,600]);
}finally{await a.close();await c.close()}
