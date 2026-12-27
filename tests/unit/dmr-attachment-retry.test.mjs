import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const source = readFileSync(new URL('../../lib/dmrAttachmentSave.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
const mod={exports:{}};
new Function('module','exports',compiled)(mod,mod.exports);
const {createDmrWithAttachments,DmrSaveError}=mod.exports;
const fileA=new File(['a'],'a.pdf',{type:'application/pdf'});
const fileB=new File(['b'],'b.pdf',{type:'application/pdf'});
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status});
function scenario({files=[fileA,fileB],submit=true,canEdit=true,failSecond=false,lostSecond=false,lostSubmit=false,createFailure=false,duplicateConflict=false}={}){
 let draft=null,remaining=[...files],created=0,submitted=0;const uploaded=new Set(),events=[];
 let fail=failSecond,lost=lostSecond,lostPost=lostSubmit;
 const request=async(url,init={})=>{
  if(url==='/api/dmr/entries'){
   created++;const payload=JSON.parse(init.body);
   events.push(['create',payload.submit]);
   if(createFailure)throw new Error('network failure');
   return reply({id:'qa-dmr-1',docNo:'DMR-QA-1',status:payload.submit?'SUBMITTED':'DRAFT'},201);
  }
  if(url==='/api/documents'){
   const file=init.body.get('file');const id=init.body.get('entityId');
   assert.equal(id,'qa-dmr-1');
   events.push(['upload',file.name]);
   if(file.name==='b.pdf'&&fail){fail=false;return reply({error:'storage offline'},400);}
   if(duplicateConflict)return reply({error:'Some other conflict'},409);
   if(uploaded.has(file.name))return reply({error:'This file is already attached to this record'},409);
   uploaded.add(file.name);
   if(file.name==='b.pdf'&&lost){lost=false;throw new Error('response lost');}
   return reply({ok:true});
  }
  if(url==='/api/dmr/entries/qa-dmr-1'&&init.method==='POST'){
   assert.equal(JSON.parse(init.body).action,'submit');
   submitted++;events.push(['submit']);
   if(lostPost){lostPost=false;throw new Error('response lost');}
   return reply({status:'SUBMITTED'});
  }
  if(url==='/api/dmr/entries/qa-dmr-1'){events.push(['read']);return reply({status:submitted?'SUBMITTED':'DRAFT'});}
  throw new Error('Unexpected route '+url);
 };
 const run=(wantSubmit=submit)=>createDmrWithAttachments({payload:{projectId:'qa'},submit:wantSubmit,files:remaining,category:'OTHER',canEdit,existingDraft:draft,request,
  onSavedDraft:d=>{draft=d;events.push(['draft-id',d.id]);},
  onUploaded:f=>{remaining=remaining.filter(x=>x!==f);},
 });
 return {run,events,state:()=>({draft,remaining,created,submitted,uploaded:[...uploaded]})};
}
test('successful attachment workflow creates draft before uploads and submits last',async()=>{
 const x=scenario();
 const res=await x.run();
 assert.equal(res.status,'SUBMITTED');assert.deepEqual(x.events,[['create',false],['draft-id','qa-dmr-1'],['upload','a.pdf'],['upload','b.pdf'],['submit']]);
});
test('partial upload rejection retains draft and retries only failed file without duplicate create',async()=>{
 const x=scenario({failSecond:true});
 await assert.rejects(x.run(),/storage offline/);
 assert.equal(x.state().draft.id,'qa-dmr-1');assert.deepEqual(x.state().remaining,[fileB]);assert.equal(x.state().submitted,0);
 const res=await x.run();assert.equal(res.status,'SUBMITTED');assert.equal(x.state().created,1);assert.equal(x.events.filter(e=>e[1]==='a.pdf').length,1);
});
test('lost upload response uses server content-scoped duplicate signal and submits once',async()=>{
 const x=scenario({lostSecond:true});
 await assert.rejects(x.run(),/response lost/);
 assert.deepEqual(x.state().remaining,[fileB]);assert.equal(x.state().submitted,0);
 assert.equal((await x.run()).status,'SUBMITTED');assert.equal(x.state().created,1);assert.equal(x.state().submitted,1);assert.deepEqual(x.state().uploaded,['a.pdf','b.pdf']);
});
test('unrelated 409 does not count an attachment as successful',async()=>{
 const x=scenario({duplicateConflict:true});
 await assert.rejects(x.run(),/Some other conflict/);assert.equal(x.state().remaining.length,2);assert.equal(x.state().submitted,0);
});
test('lost submit response reconciles the saved record status',async()=>{
 const x=scenario({lostSubmit:true});
 assert.equal((await x.run()).status,'SUBMITTED');assert.deepEqual(x.events.at(-1),['read']);assert.equal(x.state().submitted,1);
});
test('add-only user keeps direct no-attachment create-and-submit behavior',async()=>{
 const x=scenario({files:[],canEdit:false});
 assert.equal((await x.run()).status,'SUBMITTED');assert.deepEqual(x.events,[['create',true]]);
});
test('add-only attachment attempt fails before creating or uploading',async()=>{
 const x=scenario({canEdit:false});
 await assert.rejects(x.run(),/edit permission/);assert.equal(x.state().created,0);
});
test('save draft never submits even after successful uploads',async()=>{
 const x=scenario({submit:false});
 assert.equal((await x.run()).status,'DRAFT');assert.equal(x.state().submitted,0);
});
test('ambiguous create response explicitly requires reconciliation, no upload or submit',async()=>{
 const x=scenario({createFailure:true});
 await assert.rejects(x.run(),e=>e instanceof DmrSaveError&&e.creationUncertain===true);
 assert.equal(x.state().draft,null);assert.equal(x.state().submitted,0);assert.deepEqual(x.state().uploaded,[]);
});
test('retry refuses to change a draft that another actor has already submitted with outstanding files',async()=>{
 const file=new File(['a'],'left.pdf');
 const calls=[];
 await assert.rejects(createDmrWithAttachments({payload:{},submit:true,files:[file],category:'OTHER',canEdit:true,existingDraft:{id:'qa-1',docNo:'QA-1'},onSavedDraft:()=>{},onUploaded:()=>{},request:async(url,init)=>{calls.push([url,init.method]);return reply({status:'SUBMITTED'});}}),/no longer a draft/);
 assert.deepEqual(calls,[['/api/dmr/entries/qa-1',undefined]]);
});
test('retry with no queued files reports already submitted state without another mutation',async()=>{
 const calls=[];
 const result=await createDmrWithAttachments({payload:{},submit:false,files:[],category:'OTHER',canEdit:true,existingDraft:{id:'qa-1',docNo:'QA-1'},onSavedDraft:()=>{},onUploaded:()=>{},request:async(url,init)=>{calls.push([url,init.method]);return reply({status:'SUBMITTED'});}});
 assert.equal(result.status,'SUBMITTED');
 assert.deepEqual(calls,[['/api/dmr/entries/qa-1',undefined]]);
});
test('page integrates resume identity, file removal, double-click lock and uncertain-create UI guard',()=>{
 const page=readFileSync(new URL('../../app/dmr/page.tsx',import.meta.url),'utf8');
 assert.match(page,/existingDraft: saved/);
 assert.match(page,/onSavedDraft: \(draft\) => \{ saved = draft; setSavedDraft\(draft\); \}/);
 assert.match(page,/onUploaded: \(file\) => setPendingFiles/);
 assert.match(page,/if \(saveLock.current \|\| creationUncertain \|\| docUploading\) return;/);
 assert.match(page,/if \(e.creationUncertain\) setCreationUncertain\(true\)/);
 assert.match(page,/fieldset disabled=\{saving \|\| !!savedDraft \|\| creationUncertain\}/);
});
