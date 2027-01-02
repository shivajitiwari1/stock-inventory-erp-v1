import { request, chromium } from 'playwright';
import { baseURL,password,db } from './local.mjs';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
export const evidence='docs/audit/resume-20270102/';
export const launch=()=>chromium.launch(existsSync(chromium.executablePath())?{executablePath:chromium.executablePath()}:{channel:'chrome'});
export const today=new Date().toISOString().slice(0,10);
export async function login(who='maker',companyCode='qaone',secret=password){
 const api=await request.newContext({baseURL,extraHTTPHeaders:{origin:baseURL},timeout:90000,maxRedirects:0});
 const res=await api.post('/api/auth/login',{data:{companyCode,email:who+'@'+companyCode+'.invalid',password:secret}});
 assert.equal(res.status(),200,'Local login '+res.status());
 const {csrf}=await res.json();
 const call=async(path,data,expected=200,method=data?'POST':'GET')=>{
   assert.match(path,/^\/[a-z]/);
   const r=await api.fetch('/api'+path,{method,data,headers:{'x-erp-csrf':csrf}});
   const body=await r.json().catch(()=>({error:'non-JSON'}));
   const tag=[who,method,path,data?.action??'',r.status(),body.docNo??body.id??'',body.error??''].join(' ');
   console.log(tag);
   if(expected)assert.ok([expected].flat().includes(r.status()),tag);
   return {...body,http:r.status()};
 };
 return Object.assign(call,{state:()=>api.storageState(),close:()=>api.dispose()});
}
export async function rows(sql,params=[]){
 const c=await db();
 try{await c.query('BEGIN READ ONLY');await c.query('set local search_path to erp_tenant_qaone,extensions,compat');return (await c.query(sql,params)).rows} finally {await c.end()}
}
export async function browserPage(browser,api,width=1366){
 const page=await browser.newPage({baseURL,storageState:await api.state(),viewport:{width,height:850}});
 page.setDefaultTimeout(30000);
 await page.route('**/*',route=>new URL(route.request().url()).origin===baseURL?route.continue():route.abort());
 page.on('pageerror',err=>console.error('pageerror',err.message.slice(0,120)));
 page.on('response',r=>{if(r.status()>=500)console.error('server error',r.status(),new URL(r.url()).pathname)});
 return page;
}
