import mysql,{type Pool,type PoolConnection,type RowDataPacket} from 'mysql2/promise'
import {AsyncLocalStorage} from 'node:async_hooks'
import fs from 'node:fs'
import path from 'node:path'
import type {AuthUser} from './rbac'

export const controlName='medhavya_erp_platform'+(process.env.ERP_QA==='1'?'_qa':'')
const globals=globalThis as typeof globalThis & {erpPools?:Map<string,Pool>}
const pools:Map<string,Pool>=globals.erpPools??=new Map<string,Pool>()
export function config(name=controlName){
 if(name!==controlName&&!/^erp_tenant_[a-f0-9]{16}$/.test(name))throw Error('Invalid registry')
 return JSON.parse(fs.readFileSync(path.resolve('storage/private',name+'.json'),'utf8')) as {user:string,password:string,key:string}
}
export function pool(name=controlName):Pool{
 if(process.env.DB_HOST!=='127.0.0.1'||process.env.DB_PORT!=='3306')throw Error('Local database required')
 const existing=pools.get(name)
 if(existing)return existing
 if(pools.size>=9){
  const idle=[...pools.keys()].find(k=>k!==controlName)!
  void pools.get(idle)?.end()
  pools.delete(idle)
 }
 const {user,password}=config(name)
 const db=mysql.createPool({host:'127.0.0.1',port:3306,user,password,database:name,dateStrings:true,charset:'utf8mb4',connectionLimit:name===controlName?8:3,maxIdle:2,idleTimeout:30000,queueLimit:24,connectTimeout:4000,stringifyObjects:true})
 pools.set(name,db)
 return db
}
export const poolCount=()=>pools.size
export async function query<T=RowDataPacket>(sql:string,params:unknown[]=[],db:Pool|PoolConnection=pool()):Promise<T[]>{
 return (await db.query(sql,params))[0] as T[]
}
export async function transaction<T>(fn:(db:PoolConnection)=>Promise<T>){
 const c=await pool().getConnection()
 try{await c.beginTransaction();const result=await fn(c);await c.commit();return result}
 catch(e){await c.rollback();throw e}finally{c.release()}
}
export async function tenantDB(id:string,namespace:string):Promise<Pool>{
 const db=pool('erp_tenant_'+namespace)
 const [marker]=await query('select tenant,namespace,schemaVersion,database() db from tenant_marker',[],db)
 if(marker?.tenant!==id||marker.namespace!==namespace||marker.schemaVersion!==23||marker.db!=='erp_tenant_'+namespace)throw Error('Tenant unavailable')
 return db
}
export type Context={user:AuthUser; db:Pool; namespace:string; modules:string[]; terms:RowDataPacket; company:RowDataPacket; digest:string}
export const scope=new AsyncLocalStorage<Context>()
export function context(){
 const ctx=scope.getStore()
 if(!ctx)throw Error('Tenant context required')
 return ctx
}
export function storageRootPath(){
 const dir=path.resolve('storage/tenants',context().namespace)
 if(fs.realpathSync(dir)!==dir)throw Error('Unsafe storage')
 return dir
}
export function audit(actor:string,action:string,companyId:string|null=null,reason='',details:unknown={},outcome='OK',db:Pool|PoolConnection=pool()){
 return query('insert into events(requestId,actor,action,companyId,reason,details,outcome) values(uuid(),?,?,?,?,?,?)',[actor,action,companyId,reason.slice(0,500),JSON.stringify(details),outcome],db)
}
export class Rejection extends Error {constructor(public status:number,message:string){super(message)}}
export function check(condition:unknown,message='Forbidden',status=403):asserts condition{
 if(!condition)throw new Rejection(status,message)
}
export function failure(e:unknown){
 const known=e instanceof Rejection
 if(!known)console.error('Request failed',(e as {code?:string})?.code??'unexpected')
 return Response.json({error:known?e.message:'Service unavailable'},{status:known?e.status:503})
}

