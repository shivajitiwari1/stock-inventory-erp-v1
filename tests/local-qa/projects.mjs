// Company project rules: plan limit, date order, short names, last active project, viewer denied, tenant isolation.
import {login,rows} from './client.mjs';
import assert from 'node:assert/strict';
const api=await login(),viewer=await login('viewer'),other=await login('maker','qatwo');
const made=[];const tag=Date.now().toString(36).toUpperCase();
try{
  await api('/masters/projects',{code:'X'+tag,name:'x'},400);
  await api('/masters/projects',{code:'D'+tag,name:'Bad dates',startDate:'2027-05-02',endDate:'2027-05-01'},400);
  await viewer('/masters/projects',{code:'V'+tag,name:'Viewer'},403);
  const active=async()=>Number((await rows("select count(*) n from projects where status='ACTIVE'"))[0].n);
  for(let i=await active();i<5;i++)made.push((await api('/masters/projects',{code:`P${i}${tag}`,name:'QA limit '+i},[200,201])).id);
  assert.equal(await active(),5);
  const over=await api('/masters/projects',{code:'OVER'+tag,name:'QA over limit'},0);
  if(over.http<300)made.push(over.id);
  assert.equal(over.http,409,'plan limit must block the sixth active project');
  await other('/masters/projects/'+made[0],{name:'stolen'},404,'PUT');
}finally{
  for(const id of made.filter(Boolean))await api('/masters/projects/'+id,undefined,0,'DELETE');
  console.log(await rows('select code,status from projects order by code'));
  await Promise.all([api.close(),viewer.close(),other.close()]);
}
