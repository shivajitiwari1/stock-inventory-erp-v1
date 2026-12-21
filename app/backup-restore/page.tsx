'use client'
import PageLoader from '@/components/PageLoader'
import {useEffect,useState} from 'react'
import PasswordInput from '@/components/PasswordInput'
export default function Backup(){
 const [data,setData]=useState<{available:boolean,rows:Record<string,string>[]}>()
 const [message,setMessage]=useState('')
 const api='/api/company/export'
 async function request(body?:object){
  const res=await fetch(api,body?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{})
  if(!res.ok)throw Error((await res.json()).error)
  return res
 }
 useEffect(()=>{request().then(r=>r.json()).then(setData).catch(e=>setMessage(e.message))},[])
 async function submit(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault()
  const form=e.currentTarget,body=Object.fromEntries(new FormData(form))
  try{
   const action=(e.nativeEvent as SubmitEvent).submitter?.getAttribute('value')
   const result=await (await request({action,password:body.password})).json()
   if(result.token){
    const response=await request({action:'download',token:result.token,passphrase:body.passphrase})
    const link=document.createElement('a')
    link.href=URL.createObjectURL(await response.blob());link.download='company-export.enc';link.click();URL.revokeObjectURL(link.href)
    setMessage('Download requested. Store your export passphrase separately.')
   }else setMessage('Backup queued for local verification.')
   form.reset();setData(await (await request()).json())
  }catch(e){setMessage((e as Error).message)}
 }
 if(!data&&!message)return <PageLoader/>
 return <section className="dark:text-white p-6 space-y-5"><h1 className="text-2xl font-semibold">Company Backup & Export</h1><p>Portable exports exclude credentials and internal support notes. Restore requires verified owner authorization.</p>
 {message&&<p role="status">{message}</p>}
 {data&&<><form onSubmit={submit} className="grid max-w-lg gap-4"><PasswordInput className="border rounded-lg p-3" placeholder="Current password" name="password" required/><button className="p-3 bg-blue-600 text-white rounded-lg" value="request">Request verified backup</button>
 {data.available&&<><PasswordInput className="border rounded-lg p-3" name="passphrase" placeholder="New export passphrase (12+ characters)"/><button value="authorize" className="p-3 bg-indigo-600 text-white rounded-lg">Download encrypted export</button></>}</form>
 {!data.rows.length?'No backup requests.':data.rows.map((r,i)=><p key={i}>{r.created} · {r.kind} · {r.state}</p>)}<button onClick={()=>location.reload()}>Refresh status</button></>}
 </section>
}

