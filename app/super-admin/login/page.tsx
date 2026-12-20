'use client'
import {useState} from 'react'
import Link from 'next/link'
import PasswordInput from '@/components/PasswordInput'

type Challenge={csrf:string,method?:string,destination?:string,enrollment?:string|null}

export default function Login(){
 const [challenge,setChallenge]=useState<Challenge|null>(null)
 const [codes,setCodes]=useState<string[]>([])
 const [error,setError]=useState('')
 const [busy,setBusy]=useState(false)
 const [useEmail,setUseEmail]=useState(true)

 async function submit(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();setBusy(true);setError('')
  try{
   const form=Object.fromEntries(new FormData(e.currentTarget)) as Record<string,string>
   const response=await fetch('/api/platform/'+(challenge?'mfa':'login'),{
    method:'POST',
    headers:{'content-type':'application/json','x-erp-csrf':challenge?.csrf||''},
    body:JSON.stringify(challenge?form:{...form,method:useEmail?'email':'totp'}),
   })
   const data=await response.json().catch(()=>({}))
   if(!response.ok)throw Error(typeof data.error==='string'?data.error:'Sign in failed')
   if(!challenge)setChallenge(data)
   else if(Array.isArray(data.codes)&&data.codes.length)setCodes(data.codes)
   else location.replace('/super-admin/dashboard')
  }catch(err){setError(err instanceof Error?err.message:'Sign in failed')}finally{setBusy(false)}
 }

 const heading=codes.length?'Save recovery codes':challenge?'Verify your identity':'Platform sign in'
 const lead=codes.length
  ?'Store these single-use recovery codes in a secure location. They will not be shown again.'
  :challenge
   ?(challenge.method==='email'?'Enter the verification code sent to your platform email address.':'Enter the code from your authenticator app, or a recovery code.')
   :'Sign in to manage companies, subscriptions, support, and platform settings.'

 return <div className="auth"><section className="panel">
  <div className="auth-brand">
   <span className="brand-mark"><img src="/brand-icon.svg" alt="" width={42} height={42}/></span>
   <div>
    <div className="brand-name">Medhavya ERP</div>
    <div className="brand-sub">Platform control panel</div>
   </div>
  </div>

  <h1>{heading}</h1>
  <p className="lede">{lead}</p>

  {codes.length?<>
   <pre className="notice" aria-label="Recovery codes">{codes.join('\n')}</pre>
   <Link className="button primary" href="/super-admin/dashboard" style={{width:'100%',marginTop:18,minHeight:44}}>Continue to dashboard</Link>
  </>:<form className="login-form" onSubmit={submit}>
   {challenge?<>
    {challenge.enrollment&&<div className="notice" style={{display:'block'}}><p style={{margin:0}}>Add this setup key to your authenticator app, then enter the 6-digit code.</p><code>{challenge.enrollment}</code></div>}
    {challenge.method==='email'&&<div className="notice" style={{display:'block'}}><p style={{margin:0}}>We sent a 6-digit verification code to <b>{challenge.destination||'your email'}</b>. The code expires in 5 minutes.</p></div>}
    <label>{challenge.method==='email'?'Email verification code':'Authenticator or recovery code'}
     <input name="code" required inputMode={challenge.method==='email'?'numeric':'text'} autoComplete="one-time-code" maxLength={challenge.method==='email'?6:64} placeholder={challenge.method==='email'?'000000':'Enter code'} autoFocus/>
    </label>
   </>:<>
    <label>Platform email
     <input type="email" name="email" required autoComplete="username" placeholder="admin@example.com" autoFocus/>
    </label>
    <label>Password
     <PasswordInput name="password" required autoComplete="current-password" placeholder="Enter your password"/>
    </label>
   </>}
   {error&&<p role="alert" className="notice error" style={{marginTop:14}}>{error}</p>}
   <button className="primary" disabled={busy}>{busy?(challenge?'Verifying…':'Signing in…'):(challenge?'Verify code':'Continue')}</button>
   {!challenge&&<button type="button" className="link-button" onClick={()=>setUseEmail(v=>!v)}>{useEmail?'Use an authenticator app instead':'Use an email code instead'}</button>}
   {challenge&&<button type="button" className="link-button" onClick={()=>{setChallenge(null);setCodes([]);setError('')}}>Use a different account</button>}
  </form>}

  <p className="footer-note">Company user? <a href="/login">Sign in to company workspace</a></p>
 </section></div>
}
