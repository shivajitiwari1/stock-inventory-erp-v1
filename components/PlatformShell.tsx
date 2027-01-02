'use client'
import {useEffect,useRef,useState,type ReactNode} from 'react'
import {Bell,Building2,ChevronDown,CreditCard,Globe,Headset,Layers,LayoutDashboard,LogOut,Menu,PanelLeft,Settings,ShieldCheck} from 'lucide-react'
import NavigationLink from './NavigationLink'
import PageLoader from './PageLoader'
import {groups} from '@/lib/platformMenu'

const icons=[LayoutDashboard,Building2,Layers,CreditCard,Headset,Globe,Settings,Bell]
const base='/super-admin/'
/** Menu, top bar and page heading shared by every Super Admin page. */
export default function PlatformShell({page,heading,lede,trail,actions,who,loading,onLogout,children}:{page:string;heading:string;lede?:string;trail:ReactNode;actions?:ReactNode;who:string;loading:boolean;onLogout:()=>void;children:ReactNode}){
 const [search,setSearch]=useState(''),[open,setOpen]=useState(groups.findIndex(([, ...links])=>links.some(([k])=>k===page)))
 const [mobile,setMobile]=useState(false),[rail,setRail]=useState(false)
 const trigger=useRef<HTMLButtonElement>(null),searchBox=useRef<HTMLInputElement>(null)
 const collapsed=rail&&!mobile
 useEffect(()=>{
  const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'&&mobile){setMobile(false);trigger.current?.focus()}}
  if(mobile)searchBox.current?.focus()
  document.addEventListener('keydown',escape)
  return ()=>document.removeEventListener('keydown',escape)
 },[mobile])
 const side=groups.map(([label,...items],index)=>{
  const Icon=icons[index]||LayoutDashboard,active=items.some(([k])=>page===k)
  const links=items.filter(([key,l])=>(label+' '+key+' '+l).toLowerCase().includes(search.trim().toLowerCase()))
  if(!links.length)return null
  const expanded=!!search||open===index
  return index===0
   ?<NavigationLink key={label} title={label} aria-current={active?'page':undefined} className={active?'active':''} href={base+'dashboard'} onNavigate={()=>setMobile(false)}><Icon size={19}/><span>{label}</span></NavigationLink>
   :<section key={label}><button title={label} className={active?'ancestor':''} aria-expanded={expanded&&!collapsed} onClick={()=>{setRail(false);setOpen(expanded&&!collapsed?-1:index)}}><Icon size={19}/><span>{label}</span>{!collapsed&&<ChevronDown size={15} style={{marginLeft:'auto',opacity:.7}}/>}</button>
  {!collapsed&&expanded&&<div>{links.map(([k,l])=><NavigationLink key={k} href={base+k} aria-current={page===k?'page':undefined} className={page===k?'active':''} onNavigate={()=>setMobile(false)}>{l}</NavigationLink>)}</div>}</section>
 })
 return <>
 {mobile&&<div className="shade" onClick={()=>setMobile(false)}/>}
 <aside className={'side '+(mobile?'shown':collapsed?'rail':'')}>
 <div className="brand"><span className="brand-mark"><img src="/brand-icon.svg" alt="" width={34} height={34}/></span>{!collapsed&&<span>Medhavya Platform</span>}{collapsed?<button aria-label="Expand sidebar" onClick={()=>setRail(false)}><PanelLeft size={18}/></button>:<button className="collapse-btn desktop" onClick={()=>setRail(true)} title="Collapse sidebar" aria-label="Collapse sidebar"><PanelLeft size={17}/></button>}</div>
 {!collapsed&&<input ref={searchBox} placeholder="Search navigation..." aria-label="Search navigation" value={search} onChange={e=>setSearch(e.target.value)}/>}
 <nav aria-label="Platform navigation">{side.some(Boolean)?side:<p className="muted" style={{padding:'10px'}}>No matching pages</p>}</nav>
 <div className="side-bottom">
 {!collapsed&&<div className="muted" style={{padding:'6px 10px',fontSize:12}}>{who}</div>}
 
 <NavigationLink href={base+'profile'} title="Platform profile"><ShieldCheck size={18}/><span>Platform profile</span></NavigationLink>
 <NavigationLink href={base+'password'} title="Change password"><Settings size={18}/><span>Change password</span></NavigationLink>
 <button title="Logout" onClick={onLogout}><LogOut size={18}/><span>Logout</span></button>
 </div>
 </aside>
 <main>
 <PageLoader navigation />
 {loading?<PageLoader/>:<>
 <div className="page-head">
  <div>
   <div className="crumbs"><button ref={trigger} aria-label="Open navigation" className="mobile" onClick={()=>setMobile(true)}><Menu size={18}/></button><span>Platform</span><span>/</span>{trail}</div>
   <h1>{heading}</h1>
   {lede&&<p className="lede">{lede}</p>}
  </div>
  <div className="row">{actions}</div>
 </div>
 {children}
 </>}
 </main>
 </>
}
