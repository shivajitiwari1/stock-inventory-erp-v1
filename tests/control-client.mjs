import fs from 'node:fs'
import crypto from 'node:crypto'
import assert from 'node:assert/strict'
export const base='http://127.0.0.1:3107'
export const read=name=>JSON.parse(fs.readFileSync('storage/private/'+name+'.json'))
export const company=async code=>{
 const creds=read(code)
 return call(null,'/api/auth/login',{...creds,companyCode:code})
}
export async function call(s,url,body,extra={},method=body?'POST':'GET'){
 const headers={origin:base,'content-type':'application/json',cookie:s?.cookie||'','x-erp-csrf':s?.csrf||'',...extra}
 const res=await fetch(base+url,{method,headers,body:body?JSON.stringify(body):undefined,redirect:'manual'})
 const data=res.headers.get('content-type')?.includes('application/json')?await res.json():{}
 return {status:res.status,data,csrf:data.csrf,cookie:res.headers.get('set-cookie')?.split(';')[0]}
}
export function otp(key){
 const bits=[...key].map(c=>'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5,'0')).join('')
 const counter=Buffer.alloc(8)
 counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)))
 const h=crypto.createHmac('sha1',Buffer.from(bits.match(/.{8}/g).map(n=>parseInt(n,2)))).update(counter).digest()
 return String((h.readUInt32BE(h[19]&15)&0x7fffffff)%1000000).padStart(6,'0')
}
export async function owner(){
 const s=await call(null,'/api/platform/login',{...read('qa-login'),email:'owner@example.test'})
 assert.equal(s.status,200)
 if(s.data.enrollment)fs.writeFileSync('storage/private/qa-otp.json',JSON.stringify(s.data.enrollment))
 assert.equal((await call(s,'/api/platform/dashboard')).status,401)
 let res=await call(s,'/api/platform/mfa',{code:otp(read('qa-otp'))})
 if(res.status===401){
  await new Promise(resolve=>setTimeout(resolve,30500-Date.now()%30000))
  res=await call(s,'/api/platform/mfa',{code:otp(read('qa-otp'))})
 }
 assert.equal(res.status,200)
 assert.equal((await call(s,'/api/platform/mfa',{code:otp(read('qa-otp'))})).status,401)
 return res
}

