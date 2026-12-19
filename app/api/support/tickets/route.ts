import {tenantHandler} from '@/lib/tenantHandler'
import {context,query,check,audit} from '@/lib/controlDb'
import {randomUUID} from 'node:crypto'
export const GET=tenantHandler(async()=>{
 const {user}=context()
 const rows=await query('select id,subject,description,category,priority,status,updatedAt from support_tickets where companyId=? and (createdBy=? or ?=1) order by updatedAt desc limit 50',[user.companyId,user.id,user.role==='ADMIN'])
 const messages=rows.length?await query('select ticket,body,created from messages where internal=0 and ticket in (?) order by created limit 300',[rows.map(t=>t.id)]):[]
 return Response.json({rows,messages})
})
export const POST=tenantHandler(async r=>{
 const {user}=context()
 const body=await r.json()
 const {subject,description,priority,category,ticket}=body
 check(typeof description==='string'&&description.trim()&&description.length<=3000,'Enter a message',400)
 if(ticket){
  check(typeof ticket==='string')
  const [row]=await query("select id from support_tickets where id=? and companyId=? and (createdBy=? or ?=1) and status<>'CLOSED'",[ticket,user.companyId,user.id,user.role==='ADMIN'])
  check(row,'Not found',404)
  await query('insert into messages(id,ticket,actor,body,internal) values(uuid(),?,?,?,0)',[ticket,user.id,description])
  await audit(user.id,'support.reply',user.companyId,'',{ticket})
  return Response.json({ok:true})
 }
 check(typeof subject==='string'&&subject.trim()&&subject.length<=180&&typeof category==='string'&&category.length<=50&&['NORMAL','HIGH','LOW'].includes(priority))
 const id=randomUUID()
 await query('insert into support_tickets(id,companyId,subject,description,priority,category,createdBy,createdByName) values(?,?,?,?,?,?,?,?)',[id,user.companyId,subject,description,priority,category,user.id,user.name])
 await audit(user.id,'support.create',user.companyId,'',{ticket:id})
 return Response.json({id},{status:201})
})

