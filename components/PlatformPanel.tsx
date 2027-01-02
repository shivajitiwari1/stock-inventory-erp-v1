'use client'
import {useCallback,useEffect,useMemo,useRef,useState} from 'react'
import {useRouter} from 'next/navigation'
import NavigationLink from './NavigationLink'
import PageLoader from './PageLoader'
import {Area,AreaChart,Bar,BarChart,CartesianGrid,Cell,Legend,Pie,PieChart,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts'
import {Activity,AlertTriangle,Bell,Boxes,Building2,CalendarClock,CheckCircle2,ChevronDown,ClipboardList,Clock,CreditCard,Database,FileClock,FolderKanban,Globe,HardDrive,Headset,IndianRupee,LayoutDashboard,Layers,LogOut,Menu,PackageMinus,PanelLeft,ReceiptText,ScanLine,Settings,ShieldCheck,TrendingUp,Users,Wallet,Warehouse,type LucideIcon} from 'lucide-react'
import {groups,tabs,title} from '@/lib/platformMenu'
import {core,dependencies,submoduleGroups} from '@/lib/modules'
import {titleize} from '@/lib/text'
import PasswordInput from '@/components/PasswordInput'

type Row=Record<string, unknown>
type Data={
 actor:Row;csrf:string;company?:Row;access?:{modules:string[],included:string[],blocked:string[],overrides:Record<string,boolean>}
 summary?:Row;revenueTrend?:Row[];fenced?:boolean;resources?:Row;rows?:Row[];recent?:Row[];renewals?:Row[];pending?:Row[];tickets?:Row[];usage?:Row[];sessions?:Row[];policy?:Row[];terms?:Row;versions?:Row[];messages?:Row[]
}
type Control={action:string;label:string;fields?:Record<string,string|string[]>;fixed?:Row;hint?:string}
const icons=[LayoutDashboard,Building2,Layers,CreditCard,Headset,Globe,Settings,Bell]
const base='/super-admin/'
const ucwords=(v:unknown)=>String(v??'').toLowerCase().replace(/_/g,' ').replace(/(^|[\s-])([a-z])/g,(_,sep,ch)=>sep+ch.toUpperCase())
const human=(s:string)=>s.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/^./,v=>v.toUpperCase())
const show=(v:unknown)=>v==null||v===''?'—':typeof v==='boolean'?v?'Yes':'No':String(v)
const isOn=(v:unknown)=>v===true||v===1||v==='1'||v==='true'||v==='Yes'
const money=(k:string)=>/inr|amount|price|revenue|receipt|outstanding|mrr/i.test(k)
const targets:Row={registered:'companies',activeCompanies:'companies?status=ACTIVE',registrations:'registrations',suspended:'suspended',openTickets:'support',receiptsINR:'billing?status=VERIFIED',outstandingINR:'billing?status=PENDING',trials:'subscriptions',currentContracts:'subscriptions',activeSubscriptions:'subscriptions',expiring:'subscriptions',withoutBackup:'backups',provisioningAlerts:'health'}

function Badge({value}:{value:unknown}){
 const raw=String(value??'').trim()
 const v=raw.toUpperCase()
 const tone=v==='ACTIVE'||v==='READY'||v==='VERIFIED'||v==='RESOLVED'||v==='PUBLISHED'||v==='COMPLIANT'||v==='ENABLED'||v==='YES'?'good'
  :v==='PENDING'||v==='TRIAL'||v==='CONTACTED'||v==='QUALIFIED'||v==='WAITING_FOR_CUSTOMER'||v==='IN_PROGRESS'||v==='DRAFT'||v==='OPEN'||v==='EXPIRING'?'warn'
  :v==='SUSPENDED'||v==='REJECTED'||v==='FAILED'||v==='CANCELLED'||v==='CLOSED'||v==='OVERDUE'||v==='UNAVAILABLE'||v==='DISABLED'||v==='NO'?'bad'
  :v==='INHERITED'||v==='EXCLUDED'||v==='INCLUDED'?'info':'neutral'
 return <span className={`badge ${tone}`}>{show(value)}</span>
}
function isStatusKey(k:string){return /status|state|outcome|mode|provisioning|available|effective|plan|override|held|requested/i.test(k)}
function isDateKey(k:string){return /at$|date|expires|measured|touched|created|updated/i.test(k)}
function fmtDate(v:string){
 if(!/^\d{4}-\d{2}-\d{2}/.test(v))return v
 const d=new Date(v.includes('T')?v:v.replace(' ','T')+'Z')
 return Number.isNaN(d.getTime())?v:d.toLocaleString(undefined,{dateStyle:'medium',timeStyle:v.includes(':')?'short':undefined})
}
function fmtValue(k:string,v:unknown){
 if(v==null||v==='')return '—'
 if(typeof v==='boolean')return <Badge value={v}/>
 if(isStatusKey(k))return <Badge value={v}/>
 const s=String(v)
 if(money(k)&&/^-?\d+(\.\d+)?$/.test(s))return '₹'+Number(s).toLocaleString('en-IN',{maximumFractionDigits:2})
 if(isDateKey(k))return fmtDate(s)
 return s
}

const BAR_COLORS=['#60a5fa','#4ade80','#facc15','#f87171','#a78bfa','#38bdf8']
const CHART_TOOLTIP={contentStyle:{background:'#ffffff',border:'1px solid #e2e8f0',borderRadius:12,color:'#0f172a',boxShadow:'0 16px 36px rgba(2,8,23,.28)',fontSize:12,padding:'10px 12px'},labelStyle:{color:'#1d4ed8',fontWeight:700,marginBottom:4},itemStyle:{color:'#0f172a'}}
function num(v:unknown){const n=Number(String(v??'').replace(/[^0-9.-]/g,''));return Number.isFinite(n)?n:0}
function shortLabel(v:unknown,max=16){const s=String(v??'—');return s.length>max?s.slice(0,max-1)+'…':s}
function inr(v:unknown){return '₹'+num(v).toLocaleString('en-IN',{maximumFractionDigits:0})}
function compactINR(v:number){
 const a=Math.abs(v)
 if(a>=1e7)return '₹'+(v/1e7).toFixed(1).replace(/\.0$/,'')+'Cr'
 if(a>=1e5)return '₹'+(v/1e5).toFixed(1).replace(/\.0$/,'')+'L'
 if(a>=1e3)return '₹'+(v/1e3).toFixed(1).replace(/\.0$/,'')+'k'
 return '₹'+Math.round(v)
}
function ChartEmpty({text}:{text:string}){return <div className="empty" style={{padding:'36px 10px'}}><strong>No chart data</strong><span>{text}</span></div>}
function KpiCard({tone,label,value,sub,icon:Icon}:{tone:'blue'|'green'|'amber'|'red';label:string;value:string;sub?:string;icon:LucideIcon}){
 return <div className={`kpi-card kpi-${tone}`}><div className="kpi-copy"><div className="kpi-label">{label}</div><div className="kpi-value">{value}</div>{sub&&<div className="kpi-sub">{sub}</div>}</div><div className="kpi-icon"><Icon size={26}/></div></div>
}
function PastelCard({tone,label,value,icon:Icon}:{tone:'blue'|'green'|'amber'|'rose';label:string;value:string;icon:LucideIcon}){
 return <div className={`pastel-card pastel-${tone}`}><div><div className="pastel-value">{value}</div><div className="pastel-label">{label}</div></div><div className="pastel-icon"><Icon size={22}/></div></div>
}
function ChartCard({title,subtitle,children}:{title:string;subtitle:string;children:React.ReactNode}){
 return <section className="panel chart-card"><div className="panel-head"><div><h2>{title}</h2><span className="muted">{subtitle}</span></div></div>{children}</section>
}
function RevenueTrendChart({rows}:{rows:Row[]}){
 const data=rows.map(r=>({month:String(r.month??''),verified:num(r.verified),pending:num(r.pending)}))
 const has=data.some(d=>d.verified>0||d.pending>0)
 return <ChartCard title="Revenue Trend" subtitle="Verified collections and pending payments · last 6 months">
  {!data.length?<ChartEmpty text="No revenue periods available."/>:<div style={{width:'100%',height:300}}><ResponsiveContainer width="100%" height={300}>
   <AreaChart data={data} margin={{top:10,right:14,left:2,bottom:4}}>
    <defs><linearGradient id="revenueFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#3b82f6" stopOpacity={0.45}/><stop offset="100%" stopColor="#3b82f6" stopOpacity={0.02}/></linearGradient></defs>
    <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false}/>
    <XAxis dataKey="month" tick={{fill:'var(--muted)',fontSize:12}} axisLine={false} tickLine={false}/>
    <YAxis domain={[0,(dataMax:number)=>dataMax>0?dataMax:1000]} tickCount={5} tick={{fill:'var(--muted)',fontSize:12}} tickFormatter={(v:unknown)=>compactINR(num(v))} axisLine={false} tickLine={false} width={58}/>
    <Tooltip {...CHART_TOOLTIP} formatter={(v:unknown,n:unknown)=>[inr(v),String(n)]}/>
    <Area type="monotone" dataKey="verified" name="Verified collections" stroke="#3b82f6" strokeWidth={3} fill="url(#revenueFill)" dot={{r:4,fill:'#3b82f6',strokeWidth:0}} activeDot={{r:6,fill:'#60a5fa',stroke:'#fff',strokeWidth:2}}/>
    <Area type="monotone" dataKey="pending" name="Pending payments" stroke="#f59e0b" strokeWidth={2} strokeDasharray="5 4" fill="transparent" dot={{r:3,fill:'#f59e0b',strokeWidth:0}}/>
    <Legend iconType="circle" wrapperStyle={{fontSize:12,color:'var(--muted)',paddingTop:8}}/>
   </AreaChart>
  </ResponsiveContainer></div>}
  {!has&&!!data.length&&<p className="muted" style={{fontSize:12,textAlign:'center',margin:'2px 0 0'}}>No payment activity recorded in the last six months — showing zero baseline.</p>}
 </ChartCard>
}
function UsageByCompanyChart({usage}:{usage?:Row[]}){
 const metrics=[
  {key:'ocrPages',label:'OCR pages',title:'OCR Pages by Company',pick:(r:Row)=>num(r.ocrPages)},
  {key:'storage',label:'Storage (MB)',title:'Storage Used by Company',pick:(r:Row)=>Math.round(num(r.storageBytes)/1048576)},
  {key:'queued',label:'Queued OCR',title:'Queued OCR Jobs by Company',pick:(r:Row)=>num(r.queuedOCR)},
 ]
 let metric=metrics[0],rows:{name:string;value:number}[]=[]
 for(const m of metrics){
  const list=(usage||[]).map(r=>({name:String(r.name??'Company'),value:m.pick(r)})).filter(r=>r.value>0).sort((a,b)=>b.value-a.value).slice(0,6)
  if(list.length){metric=m;rows=list;break}
 }
 return <ChartCard title={metric.title} subtitle={metric.label+' · current measured usage'}>
  {!rows.length?<ChartEmpty text="No usage measurements recorded yet."/>:<div style={{width:'100%',height:300}}><ResponsiveContainer width="100%" height={300}>
   <BarChart data={rows} layout="vertical" margin={{top:8,right:24,left:6,bottom:4}}>
    <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" horizontal={false}/>
    <XAxis type="number" tick={{fill:'var(--muted)',fontSize:11}} axisLine={false} tickLine={false} tickFormatter={(v:unknown)=>num(v).toLocaleString('en-IN')}/>
    <YAxis type="category" dataKey="name" width={124} tick={{fill:'var(--muted)',fontSize:12}} axisLine={false} tickLine={false} tickFormatter={(v:unknown)=>shortLabel(v,16)}/>
    <Tooltip {...CHART_TOOLTIP} cursor={{fill:'rgba(148,163,184,.10)'}} formatter={(v:unknown)=>[num(v).toLocaleString('en-IN'),metric.label]}/>
    <Bar dataKey="value" name={metric.label} radius={[0,7,7,0]} maxBarSize={22}>{rows.map((_,i)=><Cell key={i} fill={BAR_COLORS[i%BAR_COLORS.length]}/>)}</Bar>
   </BarChart>
  </ResponsiveContainer></div>}
 </ChartCard>
}
function StatusMixChart({summary}:{summary?:Row}){
 const active=num(summary?.activeCompanies),suspended=num(summary?.suspended),archived=num(summary?.archivedCompanies),pending=num(summary?.registrations),registered=num(summary?.registered)
 const rows=[
  {name:'Active',value:active,color:'#22c55e'},
  {name:'Suspended',value:suspended,color:'#ef4444'},
  {name:'Archived',value:archived,color:'#94a3b8'},
  {name:'Pending requests',value:pending,color:'#f59e0b'},
 ].filter(r=>r.value>0)
 const total=rows.reduce((a,b)=>a+b.value,0)
 return <ChartCard title="Company Status Mix" subtitle="Active, suspended, archived and pending requests">
  {!rows.length?<ChartEmpty text="No company records yet."/>:<div className="donut-wrap"><div style={{width:'100%',height:300}}><ResponsiveContainer width="100%" height={300}>
   <PieChart>
    <Pie data={rows} dataKey="value" nameKey="name" innerRadius={72} outerRadius={104} paddingAngle={3} cornerRadius={5} stroke="var(--card)" strokeWidth={2}>{rows.map(r=><Cell key={r.name} fill={r.color}/>)}</Pie>
    <Tooltip {...CHART_TOOLTIP} formatter={(v:unknown,n:unknown)=>[num(v).toLocaleString('en-IN')+(total?' ('+Math.round(num(v)/total*100)+'%)':''),String(n)]}/>
    <Legend iconType="circle" wrapperStyle={{fontSize:12,color:'var(--muted)'}}/>
   </PieChart>
  </ResponsiveContainer></div><div className="donut-center" aria-hidden="true"><strong>{registered.toLocaleString('en-IN')}</strong><span>Companies</span></div></div>}
 </ChartCard>
}
function OperationsChart({summary}:{summary?:Row}){
 const rows=[
  {name:'Pending req.',value:num(summary?.registrations),color:'#f59e0b'},
  {name:'Open tickets',value:num(summary?.openTickets),color:'#ef4444'},
  {name:'Expiring 30d',value:num(summary?.expiring),color:'#8b5cf6'},
  {name:'Trials',value:num(summary?.trials),color:'#3b82f6'},
  {name:'No backup',value:num(summary?.withoutBackup),color:'#facc15'},
  {name:'Prov. alerts',value:num(summary?.provisioningAlerts),color:'#22c55e'},
 ]
 const has=rows.some(r=>r.value>0)
 return <ChartCard title="Operations Overview" subtitle="Open work items needing attention">
  {!has?<ChartEmpty text="Nothing needs attention right now."/>:<div style={{width:'100%',height:300}}><ResponsiveContainer width="100%" height={300}>
   <BarChart data={rows} margin={{top:12,right:10,left:-8,bottom:4}}>
    <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false}/>
    <XAxis dataKey="name" tick={{fill:'var(--muted)',fontSize:11}} interval={0} tickLine={false} axisLine={false}/>
    <YAxis allowDecimals={false} tick={{fill:'var(--muted)',fontSize:11}} width={40} tickLine={false} axisLine={false}/>
    <Tooltip {...CHART_TOOLTIP} cursor={{fill:'rgba(148,163,184,.10)'}} formatter={(v:unknown)=>[num(v).toLocaleString('en-IN'),'Count']}/>
    <Bar dataKey="value" name="Count" radius={[7,7,0,0]} maxBarSize={46}>{rows.map(r=><Cell key={r.name} fill={r.color}/>)}</Bar>
   </BarChart>
  </ResponsiveContainer></div>}
 </ChartCard>
}
function RevenueSplitChart({summary}:{summary?:Row}){
 const rows=[
  {name:'Verified receipts',value:num(summary?.receiptsINR),color:'#22c55e'},
  {name:'Outstanding',value:num(summary?.outstandingINR),color:'#f59e0b'},
  {name:'Contracted MRR',value:num(summary?.contractedMrrINR),color:'#3b82f6'},
 ].filter(r=>r.value>0)
 return <ChartCard title="Revenue Position" subtitle="Collected, outstanding and recurring revenue">
  {!rows.length?<ChartEmpty text="No payment activity recorded yet."/>:<div style={{width:'100%',height:300}}><ResponsiveContainer width="100%" height={300}>
   <BarChart data={rows} layout="vertical" margin={{top:8,right:24,left:6,bottom:4}}>
    <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" horizontal={false}/>
    <XAxis type="number" tick={{fill:'var(--muted)',fontSize:11}} axisLine={false} tickLine={false} tickFormatter={(v:unknown)=>compactINR(num(v))}/>
    <YAxis type="category" dataKey="name" width={132} tick={{fill:'var(--muted)',fontSize:12}} axisLine={false} tickLine={false}/>
    <Tooltip {...CHART_TOOLTIP} cursor={{fill:'rgba(148,163,184,.10)'}} formatter={(v:unknown)=>[inr(v),'Amount']}/>
    <Bar dataKey="value" radius={[0,7,7,0]} maxBarSize={26}>{rows.map(r=><Cell key={r.name} fill={r.color}/>)}</Bar>
   </BarChart>
  </ResponsiveContainer></div>}
 </ChartCard>
}
function SubscriptionChart({summary}:{summary?:Row}){
 const rows=[
  {name:'Active subscriptions',value:num(summary?.activeSubscriptions),color:'#22c55e'},
  {name:'Current contracts',value:num(summary?.currentContracts),color:'#3b82f6'},
  {name:'Trials',value:num(summary?.trials),color:'#8b5cf6'},
  {name:'Expiring in 30 days',value:num(summary?.expiring),color:'#f59e0b'},
 ]
 const has=rows.some(r=>r.value>0)
 return <ChartCard title="Subscription Pipeline" subtitle="Active, contracted, trial and expiring subscriptions">
  {!has?<ChartEmpty text="No subscriptions recorded yet."/>:<div style={{width:'100%',height:300}}><ResponsiveContainer width="100%" height={300}>
   <BarChart data={rows} layout="vertical" margin={{top:8,right:24,left:6,bottom:4}}>
    <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" horizontal={false}/>
    <XAxis type="number" allowDecimals={false} tick={{fill:'var(--muted)',fontSize:11}} axisLine={false} tickLine={false}/>
    <YAxis type="category" dataKey="name" width={142} tick={{fill:'var(--muted)',fontSize:12}} axisLine={false} tickLine={false}/>
    <Tooltip {...CHART_TOOLTIP} cursor={{fill:'rgba(148,163,184,.10)'}} formatter={(v:unknown)=>[num(v).toLocaleString('en-IN'),'Count']}/>
    <Bar dataKey="value" radius={[0,7,7,0]} maxBarSize={24}>{rows.map(r=><Cell key={r.name} fill={r.color}/>)}</Bar>
   </BarChart>
  </ResponsiveContainer></div>}
 </ChartCard>
}
function PlatformDashboard({summary,usage,revenueTrend}:{summary?:Row;usage?:Row[];revenueTrend?:Row[]}){
 const s=summary||{}
 const trials=num(s.trials)
 return <>
  <div className="kpi-grid">
   <KpiCard tone="blue" icon={Building2} label="Registered Companies" value={num(s.registered).toLocaleString('en-IN')} sub={`${num(s.activeCompanies).toLocaleString('en-IN')} active · ${num(s.suspended).toLocaleString('en-IN')} suspended`}/>
   <KpiCard tone="green" icon={CreditCard} label="Active Subscriptions" value={num(s.activeSubscriptions).toLocaleString('en-IN')} sub={`${trials.toLocaleString('en-IN')} trial${trials===1?'':'s'} · ${num(s.currentContracts).toLocaleString('en-IN')} contracts`}/>
   <KpiCard tone="amber" icon={Clock} label="Pending Registrations" value={num(s.registrations).toLocaleString('en-IN')} sub="Awaiting verification or clarification"/>
   <KpiCard tone="red" icon={Headset} label="Open Support Tickets" value={num(s.openTickets).toLocaleString('en-IN')} sub={`${num(s.expiring).toLocaleString('en-IN')} renewals due within 30 days`}/>
  </div>
  <div className="dashboard-grid">
   <RevenueTrendChart rows={revenueTrend||[]}/>
   <UsageByCompanyChart usage={usage}/>
  </div>
  <div className="pastel-grid">
   <PastelCard tone="blue" icon={IndianRupee} label="Verified Receipts" value={inr(s.receiptsINR)}/>
   <PastelCard tone="green" icon={TrendingUp} label="Contracted MRR" value={inr(s.contractedMRRinINR)}/>
   <PastelCard tone="amber" icon={Wallet} label="Outstanding Payments" value={inr(s.outstandingINR)}/>
   <PastelCard tone="rose" icon={CalendarClock} label="Expiring in 30 Days" value={num(s.expiring).toLocaleString('en-IN')}/>
  </div>
  <div className="dashboard-grid">
   <StatusMixChart summary={s}/>
   <OperationsChart summary={s}/>
  </div>
 </>
}
function CompanySnapshot({summary}:{summary:Row}){
 const s=summary
 const storageMB=Math.round(num(s.storageBytes)/1048576)
 const cards=[
  {name:'Materials',value:num(s.materials),color:'#3b82f6'},
  {name:'Active users',value:num(s.activeUsers),color:'#22c55e'},
  {name:'Warehouses',value:num(s.warehouses),color:'#f59e0b'},
  {name:'Projects',value:num(s.projects),color:'#8b5cf6'},
  {name:'Open orders',value:num(s.openOrders),color:'#0ea5e9'},
  {name:'Posted receipts',value:num(s.postedReceipts),color:'#14b8a6'},
  {name:'Pending receipts',value:num(s.pendingReceipts),color:'#f97316'},
  {name:'Pending approvals',value:num(s.pendingApprovals),color:'#ef4444'},
  {name:'Stockouts',value:num(s.stockouts),color:'#dc2626'},
  {name:'Queued OCR',value:num(s.queuedOCR),color:'#a855f7'},
 ]
 const peak=Math.max(...cards.map(c=>c.value),1)
 const usageRows=[
  {name:'OCR pages this month',value:num(s.ocrPages),color:'#3b82f6'},
  {name:'Posted receipts',value:num(s.postedReceipts),color:'#22c55e'},
  {name:'Pending receipts',value:num(s.pendingReceipts),color:'#f59e0b'},
  {name:'Queued OCR',value:num(s.queuedOCR),color:'#8b5cf6'},
 ].filter(r=>r.value>0)
 return <>
  <div className="kpi-grid">
   <KpiCard tone="blue" icon={Building2} label="Materials" value={num(s.materials).toLocaleString('en-IN')} sub={`${num(s.warehouses).toLocaleString('en-IN')} active warehouses`}/>
   <KpiCard tone="green" icon={Users} label="Active Users" value={num(s.activeUsers).toLocaleString('en-IN')} sub={`${num(s.projects).toLocaleString('en-IN')} active projects`}/>
   <KpiCard tone="amber" icon={CreditCard} label="Open Purchase Orders" value={num(s.openOrders).toLocaleString('en-IN')} sub={`${num(s.pendingReceipts).toLocaleString('en-IN')} receipts pending`}/>
   <KpiCard tone="red" icon={AlertTriangle} label="Items Needing Attention" value={(num(s.stockouts)+num(s.pendingApprovals)).toLocaleString('en-IN')} sub={`${num(s.stockouts).toLocaleString('en-IN')} stockouts · ${num(s.pendingApprovals).toLocaleString('en-IN')} approvals`}/>
  </div>
  <div className="dashboard-grid">
   <ChartCard title="Operational Overview" subtitle="Live company snapshot · measured usage">
    <div className="ops-list">{cards.map(c=><div key={c.name} className="ops-row"><span className="ops-name">{c.name}</span><div className="ops-track"><i style={{width:Math.max(4,Math.round(c.value/peak*100))+'%',background:c.color}}/></div><b>{c.value.toLocaleString('en-IN')}</b></div>)}</div>
   </ChartCard>
   <ChartCard title="OCR & Storage Usage" subtitle={`${num(s.ocrPages).toLocaleString('en-IN')} OCR pages this month · ${storageMB.toLocaleString('en-IN')} MB stored`}>
    {!usageRows.length?<ChartEmpty text="No OCR activity recorded yet."/>:<div style={{width:'100%',height:300}}><ResponsiveContainer width="100%" height={300}>
     <PieChart>
      <Pie data={usageRows} dataKey="value" nameKey="name" innerRadius={72} outerRadius={104} paddingAngle={3} cornerRadius={5} stroke="var(--card)" strokeWidth={2}>{usageRows.map(r=><Cell key={r.name} fill={r.color}/>)}</Pie>
      <Tooltip {...CHART_TOOLTIP}/>
      <Legend iconType="circle" wrapperStyle={{fontSize:12,color:'var(--muted)'}}/>
     </PieChart>
    </ResponsiveContainer></div>}
   </ChartCard>
  </div>
 </>
}
const TILE_META:Record<string,{icon:LucideIcon,tone:string}> = {
 registered:{icon:Building2,tone:'blue'}, activeCompanies:{icon:Building2,tone:'green'}, suspended:{icon:Building2,tone:'red'},
 openTickets:{icon:Headset,tone:'amber'}, receiptsINR:{icon:IndianRupee,tone:'green'}, outstandingINR:{icon:Wallet,tone:'amber'},
 trials:{icon:TrendingUp,tone:'violet'}, currentContracts:{icon:CreditCard,tone:'blue'}, activeSubscriptions:{icon:CreditCard,tone:'green'},
 expiring:{icon:CalendarClock,tone:'amber'}, withoutBackup:{icon:Database,tone:'red'}, provisioningAlerts:{icon:AlertTriangle,tone:'red'},
 activeUsers:{icon:Users,tone:'blue'}, materials:{icon:Boxes,tone:'green'}, warehouses:{icon:Warehouse,tone:'violet'},
 projects:{icon:FolderKanban,tone:'amber'}, openOrders:{icon:ClipboardList,tone:'blue'}, postedReceipts:{icon:ReceiptText,tone:'green'},
 pendingReceipts:{icon:FileClock,tone:'amber'}, materialIssues:{icon:PackageMinus,tone:'red'}, pendingApprovals:{icon:CheckCircle2,tone:'amber'},
 stockouts:{icon:AlertTriangle,tone:'red'}, ocrPages:{icon:ScanLine,tone:'teal'}, queuedOcr:{icon:Clock,tone:'violet'},
 storageBytes:{icon:HardDrive,tone:'blue'}, measured:{icon:CalendarClock,tone:'slate'}, measuredUtc:{icon:CalendarClock,tone:'slate'}, measuredAt:{icon:CalendarClock,tone:'slate'},
}
const TILE_TONES=['blue','green','amber','violet','teal','red','slate']
function toneFor(k:string){const known=TILE_META[k]?.tone;if(known)return known;let h=0;for(const c of k)h=(h*31+c.charCodeAt(0))%997;return TILE_TONES[h%TILE_TONES.length]}
function iconFor(k:string){return TILE_META[k]?.icon??Activity}
function humanBytes(n:number){if(!n)return '0 B';const units=['B','KB','MB','GB','TB'];const i=Math.min(units.length-1,Math.floor(Math.log(n)/Math.log(1024)));return (n/1024**i).toFixed(i?1:0)+' '+units[i]}
function tileValue(k:string,v:unknown){
 if(v==null||v==='')return '-'
 if(typeof v==='boolean')return v?'Yes':'No'
 const s=String(v)
 if(/bytes$/i.test(k)&&/^\d+(\.\d+)?$/.test(s))return humanBytes(Number(s))
 if(/(inr|amount|price|revenue|outstanding|mrr)/i.test(k)&&/^-?\d+(\.\d+)?$/.test(s))return inr(s)
 if(isDateKey(k))return fmtDate(s)
 if(/^\d+(\.\d+)?$/.test(s))return Number(s).toLocaleString('en-IN',{maximumFractionDigits:2})
 return s
}
function Tiles({data}:{data?:Row}){
 if(!data||!Object.keys(data).length)return null
 return <div className="tiles">{Object.entries(data).map(([k,v])=>{const Icon=iconFor(k);return <div key={k} className={'tile '+toneFor(k)}><div className="tile-head"><span className="tile-label">{targets[k]?<NavigationLink href={base+targets[k]}>{human(k)}</NavigationLink>:human(k)}</span><span className="tile-icon"><Icon size={17}/></span></div><strong>{tileValue(k,v)}</strong></div>})}</div>
}
function Table({rows,heading,buttons,empty,only}:{rows?:Row[],heading?:string,buttons?:(r:Row)=>React.ReactNode,empty?:string,only?:string[]}){
 const [sort,setSort]=useState<{key:string;dir:1|-1}|null>(null)
 const available=(rows?.length?Object.keys(rows[0]):[]).filter(k=>!['id','companyId','adminId','subscriptionId','versionId','terms','metrics','draft','backupId'].includes(k))
 const keys=only?available.filter(k=>only.includes(k)):available
 const sorted=useMemo(()=>{
  if(!rows)return []
  if(!sort)return rows
  return [...rows].sort((a,b)=>{
   const av=a[sort.key],bv=b[sort.key]
   const an=Number(av),bn=Number(bv)
   const numeric=av!==''&&bv!==''&&av!=null&&bv!=null&&Number.isFinite(an)&&Number.isFinite(bn)
   const cmp=numeric?an-bn:String(av??'').localeCompare(String(bv??''),undefined,{numeric:true,sensitivity:'base'})
   return cmp*sort.dir
  })
 },[rows,sort])
 const toggle=(key:string)=>setSort(prev=>prev?.key===key?{key,dir:prev.dir===1?-1:1}:{key,dir:1})
 if(!rows)return null
 return <section className="panel"><div className="panel-head">{heading&&<h2>{heading}</h2>}{!!rows.length&&<span className="muted">{rows.length} record{rows.length===1?'':'s'}</span>}</div>{!rows.length?<div className="empty"><strong>No records</strong><span>{empty||'Nothing to display for this view yet.'}</span></div>:<div className="scroll"><table><thead><tr>{keys.map(k=><th key={k} className="sortable" onClick={()=>toggle(k)} aria-sort={sort?.key===k?(sort.dir===1?'ascending':'descending'):'none'}>{human(k)}<span className="sort-ind" aria-hidden="true">{sort?.key===k?(sort.dir===1?'\u25B2':'\u25BC'):'\u2195'}</span></th>)}{buttons&&<th className="actions-col">Actions</th>}</tr></thead><tbody>{sorted.map((r,i)=><tr key={String(r.id||i)}>{keys.map(k=><td key={k}>{k==='name'&&r.code?<NavigationLink className="entity-link" href={base+'companies/'+String(r.id||'')}>{String(r.name||'-')}</NavigationLink>:(()=>{const value=fmtValue(k,r[k]);return typeof value==='string'?titleize(value):value})()}</td>)}{buttons&&<td className="actions-col"><div className="row">{buttons(r)}</div></td>}</tr>)}</tbody></table></div>}</section>
}
function ModuleToggle({row,busy,onSet}:{row:Row;busy:boolean;onSet:(mode:string)=>void}){
 const current=String(row.override||'Inherited').toLowerCase()
 const options:[string,string,LucideIcon][]=[['enable','Enable',CheckCircle2],['disable','Disable',AlertTriangle],['inherit','Inherit',Layers]]
 return <div className="perm-toggle" role="group" aria-label={'Module access for '+String(row.key||'')}>{options.map(([mode,label,Icon])=><button key={mode} type="button" disabled={busy} onClick={()=>onSet(mode)} className={'perm-btn '+mode+(current.startsWith(mode)?' active':'')} aria-pressed={current.startsWith(mode)} title={label+' module access'}><Icon size={13}/>{label}</button>)}</div>
}
function PlatformProfile({actor}:{actor:Row}){
 const name=String(actor.name||'Platform administrator')
 const email=String(actor.email||'')
 const initials=name.split(' ').filter(Boolean).map(p=>p[0]).slice(0,2).join('').toUpperCase()||'SA'
 return <section className="panel profile-panel">
  <div className="profile-hero">
   <span className="profile-mark">{initials}</span>
   <div className="profile-id">
    <h2>{name}<span className="badge good">Platform Super Admin</span></h2>
    <p>{email||'No email on record'} · SaaS owner control panel</p>
   </div>
  </div>
  <div className="profile-grid">
   <div className="profile-card span-7">
    <div className="profile-card-head"><span className="profile-card-icon blue"><ShieldCheck size={16}/></span><h3>Account</h3><span className="muted">Platform principal</span></div>
    <div className="profile-detail-grid">
     <div className="profile-detail"><span>Name</span><b>{name}</b></div>
     <div className="profile-detail"><span>Email</span><b>{email||'-'}</b></div>
     <div className="profile-detail"><span>Portal</span><b>Platform administration</b></div>
     <div className="profile-detail"><span>Access</span><b>Full SaaS owner access</b></div>
    </div>
   </div>
   <div className="profile-card span-5">
    <div className="profile-card-head"><span className="profile-card-icon amber"><Settings size={16}/></span><h3>Quick actions</h3></div>
    <div className="profile-actions">
     <NavigationLink className="button primary" href={base+'password'}>Change password</NavigationLink>
     <NavigationLink className="button" href={base+'audit'}>Security &amp; audit logs</NavigationLink>
     <NavigationLink className="button" href={base+'dashboard'}>Platform dashboard</NavigationLink>
    </div>
   </div>
  </div>
 </section>
}
const planFields={planKey:'',name:'',monthlyPrice:'',annualPrice:'',gstPercent:'',trialDays:'',userLimit:'',warehouseLimit:'',projectLimit:'',storageLimitMb:'',ocrPageLimit:'',supportTier:'',modules:Object.keys(dependencies).join(',')}
const DETAIL_HIDE=new Set(['id','companyId','adminId','subscriptionId','versionId','terms','metrics','draft','backupId'])
function CompanyDetails({row}:{row:Row}){
 const keys=Object.keys(row).filter(k=>!DETAIL_HIDE.has(k)&&row[k]!==undefined&&row[k]!==null&&row[k]!==''&&typeof row[k]!=='object')
 const get=(k:string)=>keys.includes(k)?row[k]:undefined
 const provisioning=String(row.provisioning??'').toUpperCase()
 const ready=provisioning==='READY'
 const pct=ready?100:isOn(row.held)?25:provisioning?55:10
 const dates=keys.filter(k=>isDateKey(k)&&/^\d{4}-\d{2}-\d{2}/.test(String(row[k])))
 const initial=String(row.name||row.code||'C').charAt(0).toUpperCase()
 const adminName=String(row.adminName||'Company administrator')
 const adminInitials=adminName.split(' ').filter(Boolean).map(p=>p[0]).slice(0,2).join('').toUpperCase()||'CA'
 const identityKeys=['legalName','code','city','country','address','gstin','phone','email'].filter(k=>get(k)!==undefined)
 const subscriptionKeys=['plan','subscription','cycle','expiresAt'].filter(k=>get(k)!==undefined)
 const lifecycleKeys=['status','provisioning','held','schemaVersion'].filter(k=>get(k)!==undefined)
 const extras=keys.filter(k=>!['name','adminName','adminEmail',...identityKeys,...subscriptionKeys,...lifecycleKeys,...dates].includes(k))
 return <section className="panel profile-panel">
  <div className="profile-hero">
   <span className="profile-mark">{initial}</span>
   <div className="profile-id">
    <h2>{String(row.name||'Company')}<Badge value={row.status}/>{row.provisioning!=null&&<Badge value={row.provisioning}/>}</h2>
    <p>{String(row.code||'No code')} · {String(row.plan||'No plan')} plan · {String(row.subscription||'No subscription')}{row.cycle?' · '+String(row.cycle):''}</p>
   </div>
   <div className="profile-readiness">
    <div className="readiness-ring" style={{background:`conic-gradient(${ready?'#22c55e':pct>=55?'#f59e0b':'#f87171'} 0 ${pct}%, var(--line) ${pct}% 100%)`}}>
     <div className="readiness-center"><strong>{pct}%</strong><span>Provisioned</span></div>
    </div>
    <div className="readiness-copy"><b>{ready?'Provisioning ready':pct>=55?'Provisioning in progress':'Awaiting provisioning'}</b><span>Schema v{String(row.schemaVersion??'-')} · {dates.length} tracked date{dates.length===1?'':'s'}</span></div>
   </div>
  </div>
  <div className="profile-grid">
   <div className="profile-card span-7">
    <div className="profile-card-head"><span className="profile-card-icon blue"><Building2 size={16}/></span><h3>Company identity</h3><span className="muted">{identityKeys.length} fields</span></div>
    {identityKeys.length?<div className="profile-detail-grid">{identityKeys.map(k=><div key={k} className="profile-detail"><span>{human(k)}</span><b>{fmtValue(k,row[k])}</b></div>)}</div>:<p className="muted" style={{margin:0,fontSize:12}}>No identity details on record.</p>}
   </div>
   <div className="profile-card span-5">
    <div className="profile-card-head"><span className="profile-card-icon green"><Users size={16}/></span><h3>Administrator</h3></div>
    <div className="profile-admin"><span className="profile-admin-avatar">{adminInitials}</span><div className="profile-admin-meta"><b>{adminName}</b><a href={'mailto:'+String(row.adminEmail||'')}>{String(row.adminEmail||'No email on record')}</a></div></div>
    <div className="profile-admin-foot"><span className="erp-pill erp-pill-good" style={{fontSize:10}}>Primary contact</span><span className="muted" style={{fontSize:11.5}}>Receives access and billing notices</span></div>
   </div>
   <div className="profile-card span-5">
    <div className="profile-card-head"><span className="profile-card-icon violet"><CreditCard size={16}/></span><h3>Subscription</h3><span className="muted">{subscriptionKeys.length} fields</span></div>
    {subscriptionKeys.length?<div className="profile-rows">{subscriptionKeys.map(k=><div key={k} className="profile-row"><span className="profile-row-label">{human(k)}</span><span className="profile-row-value">{fmtValue(k,row[k])}</span></div>)}</div>:<p className="muted" style={{margin:0,fontSize:12}}>No subscription assigned.</p>}
   </div>
   <div className="profile-card span-7">
    <div className="profile-card-head"><span className="profile-card-icon amber"><Clock size={16}/></span><h3>Lifecycle &amp; dates</h3><span className="muted">{lifecycleKeys.length} states · {dates.length} dates</span></div>
    <div className="profile-status-row">{lifecycleKeys.map(k=><div key={k} className="profile-mini"><span>{human(k)}</span><b>{fmtValue(k,row[k])}</b></div>)}</div>
    {!!dates.length&&<div className="profile-timeline">{dates.map(k=><div key={k} className="profile-timeline-item"><span>{human(k).replace(/ At$/,'')}</span><b>{fmtDate(String(row[k]))}</b></div>)}</div>}
   </div>
   {extras.length>0&&<div className="profile-card span-12">
    <div className="profile-card-head"><span className="profile-card-icon slate"><Layers size={16}/></span><h3>Additional attributes</h3><span className="muted">{extras.length}</span></div>
    <div className="profile-detail-grid">{extras.map(k=><div key={k} className="profile-detail"><span>{human(k)}</span><b>{fmtValue(k,row[k])}</b></div>)}</div>
   </div>}
  </div>
 </section>
}
export default function Panel({path,filter}:{path:string[],filter:string}){
 const router=useRouter()
 const [page,id,tab='overview']=path,api='/api/platform/'+path.join('/')
 const [data,setData]=useState<Data>()
 const [error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false)
 const [search,setSearch]=useState(''),[open,setOpen]=useState(groups.findIndex(([, ...links])=>links.some(([k])=>k===page)))
 const [mobile,setMobile]=useState(false),[rail,setRail]=useState(false)
 const [control,setControl]=useState<Control>()
 const [reset,setReset]=useState<{token:string;company:string}|null>(null)
 const [resetForm,setResetForm]=useState({password:'',confirm:''})
 const [resetBusy,setResetBusy]=useState(false)
 const [resetError,setResetError]=useState('')
 const [resetDone,setResetDone]=useState(false)
 const dialog=useRef<HTMLDialogElement>(null),resetDialog=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLButtonElement>(null),searchBox=useRef<HTMLInputElement>(null)
 const [nonce,setNonce]=useState(0)
 const reload=useCallback(()=>{setNonce(n=>n+1)},[])
 useEffect(()=>{
  const controller=new AbortController()
  ;(async()=>{
   try{
    const res=await fetch(api+'?'+filter,{cache:'no-store',signal:controller.signal})
    const payload=await res.json().catch(()=>({}))
    if(controller.signal.aborted)return
    if(!res.ok)throw Error(typeof payload.error==='string'?payload.error:'Request failed')
    setData(payload);setError('')
   }catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Request failed')}
  })()
  return ()=>controller.abort()
 },[api,filter,nonce])
 useEffect(()=>{
  const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'&&mobile){setMobile(false);trigger.current?.focus()}}
  if(mobile)searchBox.current?.focus()
  document.addEventListener('keydown',escape)
  return ()=>document.removeEventListener('keydown',escape)
 },[mobile])
 useEffect(()=>{if(control)dialog.current?.showModal()},[control])
 useEffect(()=>{if(reset&&!resetDone)resetDialog.current?.showModal()},[reset,resetDone])
 const company=data?.company,collapsed=rail&&!mobile
 async function submit(form:FormData,logout=false){
  setBusy(true);setError('');setMessage('')
  try{
   const response=await fetch(logout?'/api/platform/logout':api,{method:'POST',headers:{'content-type':'application/json','x-erp-csrf':data?.csrf||''},body:JSON.stringify({...Object.fromEntries(form),...control?.fixed,action:control?.action})})
   const result=await response.json().catch(()=>({}))
   if(!response.ok)throw Error(typeof result.error==='string'?result.error:'Request failed')
   if(logout||['password','revokePlatform'].includes(control?.action||''))return location.replace(base+'login')
    if(control?.action==='deleteCompany')return location.replace(base+'companies')
   if(typeof result.secret==='string'&&result.secret){
    setReset({token:result.secret,company:String(company?.name||'company administrator')})
    setResetForm({password:'',confirm:''});setResetError('');setResetDone(false)
    setMessage('Password reset ready. Set the new company password now (expires in 15 minutes, single use).')
   } else {
    setMessage('Changes saved.')
   }
   await reload()
  }catch(e){const m=e instanceof Error?e.message:'Request failed';if(m.includes('Sign in again'))location.replace(base+'login');else setError(m)}finally{setBusy(false);dialog.current?.close();setControl(undefined);window.scrollTo(0,0)}
 }
 async function override(key:string,mode:string){
 setError('');setMessage('');setBusy(true)
 try{
  const response=await fetch(api,{method:'POST',headers:{'content-type':'application/json','x-erp-csrf':data?.csrf||''},body:JSON.stringify({key,mode,reason:'Module access set to '+mode+' from the module access table.',action:'override',confirm:String(company?.code||'')})})
  const result=await response.json().catch(()=>({}))
  if(!response.ok)throw Error(typeof result.error==='string'?result.error:'Request failed')
  setMessage(typeof result.message==='string'?result.message:'Module access updated.')
  reload()
 }catch(e){const m=e instanceof Error?e.message:'Request failed';if(m.includes('Sign in again'))location.replace(base+'login');else setError(m)}finally{setBusy(false)}
 }
const btn=(action:string,label:string,fields:Control['fields']={},fixed:Row={},hint='',kind='')=><button className={kind} onClick={()=>setControl({action,label,fields,fixed,hint})}>{label}</button>
 const companyList=(['companies','suspended','archived','access','subscriptions'] as string[]).includes(page)&&!id
 const params=new URLSearchParams(filter),num=Number(params.get('page')||1)
 function link(n:number){const p=new URLSearchParams(filter);p.set('page',String(n));return '?'+p}
 function rowButtons(row:Row){
  const target=String(row.id||'')
  if(companyList){const icons:Record<string,LucideIcon>={overview:LayoutDashboard,dashboard:TrendingUp,modules:Layers,subscription:CreditCard,security:ShieldCheck};return <>{Object.entries(tabs).slice(0,5).map(([k,v])=>{const Icon=icons[k]||LayoutDashboard;return <NavigationLink key={k} className="button action-icon" title={v} aria-label={v} href={base+'companies/'+String(target)+'/'+k}><Icon size={15}/></NavigationLink>})}</>}
  if(page==='registrations'&&['PENDING','CLARIFY'].includes(String(row.status||'')))return <>{btn('approve','Verify and approve',{confirm:''},{target},'Confirm manual verification by entering '+String(row.companyCode||'')+'. Provisioning runs locally.','primary')}{btn('clarify','Request clarification',{},{target})}{btn('reject','Reject',{},{target},'','danger')}</>
  if(page==='billing'&&String(row.status||'')==='PENDING')return <>{btn('verify','Verify full payment',{reference:''},{target},'Verify receipt against invoice '+String(row.invoiceNo||''),'primary')}{btn('rejectPayment','Reject payment',{reference:''},{target},'','danger')}</>
  if(page==='modules'&&!row.core){const on=isOn(row.available);return btn('global',on?'Disable globally':'Enable globally',{},{key:String(row.key||''),mode:on?'disable':'enable'},String(row.key||'')+' · Currently entitled companies '+show(row.companies))}
  if(page==='support')return <div className="stack">{btn('reply','Reply',{body:''},{target})}{btn('note','Internal note',{body:''},{target})}{btn('transition','Update status',{mode:['ASSIGNED','IN_PROGRESS','WAITING_FOR_CUSTOMER','RESOLVED','CLOSED','OPEN'],body:''},{target},'Assignment is to your account. Add the resolution when resolving.','primary')}{data?.messages?.filter(m=>String(m.ticket||'')===target).slice(-2).map((m,i)=><p key={i} className="muted" style={{margin:0,maxWidth:320}}>{m.internal==='1'||m.internal==='true'?'Internal: ':''}{String(m.body??'')}</p>)}</div>
  if(['demos','enquiries'].includes(page))return btn('contact','Update',page==='demos'?{mode:['CONTACTED','QUALIFIED','CLOSED'],scheduled:''}:{mode:['CONTACTED','QUALIFIED','CLOSED']},{target},'','primary')
  return null
 }
 const access=data?.access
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
 const heading=company?.name||company?.code||title(page)||'Platform'
 return <>
 {mobile&&<div className="shade" onClick={()=>setMobile(false)}/>}
 <aside className={'side '+(mobile?'shown':collapsed?'rail':'')}>
 <div className="brand"><span className="brand-mark"><img src="/brand-icon.svg" alt="" width={34} height={34}/></span>{!collapsed&&<span>Medhavya Platform</span>}{collapsed?<button aria-label="Expand sidebar" onClick={()=>setRail(false)}><PanelLeft size={18}/></button>:<button className="collapse-btn desktop" onClick={()=>setRail(true)} title="Collapse sidebar" aria-label="Collapse sidebar"><PanelLeft size={17}/></button>}</div>
 {!collapsed&&<input ref={searchBox} placeholder="Search navigation..." aria-label="Search navigation" value={search} onChange={e=>setSearch(e.target.value)}/>}
 <nav aria-label="Platform navigation">{side.some(Boolean)?side:<p className="muted" style={{padding:'10px'}}>No matching pages</p>}</nav>
 <div className="side-bottom">
 {!collapsed&&<div className="muted" style={{padding:'6px 10px',fontSize:12}}>{String(data?.actor?.name||data?.actor?.email||'Platform administrator')}</div>}
 
 <NavigationLink href={base+'profile'} title="Platform profile"><ShieldCheck size={18}/><span>Platform profile</span></NavigationLink>
 <NavigationLink href={base+'password'} title="Change password"><Settings size={18}/><span>Change password</span></NavigationLink>
 <button title="Logout" onClick={()=>submit(new FormData(),true)}><LogOut size={18}/><span>Logout</span></button>
 </div>
 </aside>
 <main>
 <PageLoader navigation />
 {!data&&!error?<PageLoader/>:<>
 <div className="page-head">
  <div>
   <div className="crumbs"><button ref={trigger} aria-label="Open navigation" className="mobile" onClick={()=>setMobile(true)}><Menu size={18}/></button><span>Platform</span><span>/</span>{id?<><NavigationLink href={base+'companies'}>Companies</NavigationLink><span>/</span><span>{String(company?.name||company?.code||'Company')}</span><span>/</span><span>{tabs[tab]||tab}</span></>:<span>{String(title(page)||heading)}</span>}</div>
   <h1>{String(heading)}</h1>
   {!id&&page==='dashboard'&&<p className="lede">Monitor company operations, subscriptions, support activity, and platform health from one place.</p>}
  </div>
  <div className="row">
   {page==='password'&&btn('password','Change password',{currentPassword:'',newPassword:''},undefined,'Use a strong password you do not reuse elsewhere.','primary')}
   {page==='settings'&&btn('configure','Registration policy',{value:['open','closed']},undefined,'Control whether new company registrations are accepted.','primary')}
   {page==='backups'&&btn('schedule','Edit backup interval',{value:['0','1','7']},undefined,'Automatic interval in days. 0 disables automatic scheduling.','primary')}
   {page==='plans'&&btn('draft','New plan draft',planFields,undefined,'Create a draft plan version. Publishing makes it available for assignment.','primary')}
  </div>
 </div>
 {error&&<div role="alert" className="notice error"><p>{error}</p><div className="row"><button onClick={()=>{setError('');reload()}}>Retry</button><button onClick={()=>setError('')}>Dismiss</button>{/sign in|session|expired|unauthor/i.test(error)&&<a className="button" href={base+'login'}>Sign in again</a>}</div></div>}
{message&&<div role="status" className="notice"><p style={{margin:0,minWidth:220,flex:'1 1 280px'}}>{message}</p><div className="row" style={{marginLeft:'auto'}}>{reset&&<><button className="primary" onClick={()=>{window.open(location.origin+'/reset-password?token='+encodeURIComponent(reset.token),'erp-reset-password','popup=yes,width=560,height=760');}}>Open reset password form</button><button onClick={()=>{void navigator.clipboard?.writeText(location.origin+'/reset-password?token='+encodeURIComponent(reset.token)).catch(()=>{});}}>Copy link</button></>}<button onClick={()=>{setMessage('');setReset(null)}}>Dismiss</button></div></div>}
 {data&&<>
 {company&&<><nav className="tabs" aria-label="Company sections">{Object.entries(tabs).map(([k,v])=><NavigationLink key={k} className={'button '+(tab===k?'active':'')} aria-current={tab===k?'page':undefined} href={base+'companies/'+id+'/'+k}>{v}</NavigationLink>)}</nav>
 {tab==='dashboard'?<div className="notice"><p>Viewing {String(company.name||company.code||'company')} in read-only Super Admin mode.{data.fenced?' Live reporting is unavailable while the company is suspended or not provisioned. Reactivate it from Security to resume metrics.':''}</p><NavigationLink className="button" href={base+'dashboard'}>Back to Platform Dashboard</NavigationLink></div>:<div className="meta"><span className="meta-chip">Code <b>{show(company.code)}</b></span><span className="meta-chip">Status <b>{show(company.status)}</b></span><span className="meta-chip">Plan <b>{show(company.plan||'No current plan')}</b></span><span className="meta-chip">Subscription <b>{show(company.subscription||'Unassigned')}</b></span><span className="meta-chip">Provisioning <b>{show(company.provisioning)}</b></span></div>}
 {tab==='overview'&&<><CompanyDetails row={company}/> {!data.summary&&<div className="notice"><p>Open Company Dashboard to refresh usage and reporting metrics.</p></div>}</>}
{tab==='security'&&(()=>{const requested=isOn(company.requested);const held=isOn(company.held);const adminName=String(company.adminName||'Company administrator');const adminInitials=adminName.split(' ').filter(Boolean).map(p=>p[0]).slice(0,2).join('').toUpperCase()||'CA';return <section className="panel"><div className="panel-head"><h2>Administrator access</h2><Badge value={company.status}/></div><div className="admin-card"><span className="admin-avatar">{adminInitials}</span><div className="admin-meta"><b>{adminName}</b><span>{show(company.adminEmail)}</span></div><span className="admin-role">Company administrator</span></div><div className="row admin-actions">{String(company.status)==='ACTIVE'?btn('suspend','Suspend company',undefined,undefined,'Suspending blocks company access.','danger'):String(company.status)==='SUSPENDED'&&!requested?btn('reactivate','Reactivate company',undefined,undefined,'Restore company access.','primary'):null}{btn('revoke','Revoke sessions',undefined,undefined,'Sign out all active company sessions.')}{String(company.status)==='ACTIVE'&&btn('reset','Reset company password',{},{target:String(company.adminId||'')},'Generates a one-time reset link for the verified company administrator. Existing sessions are revoked.')}{String(company.status)==='SUSPENDED'&&!held&&process.env.NODE_ENV!=='production'&&btn('deleteCompany','Delete company',{confirmDelete:''},undefined,'Permanently removes the company and its platform records. This cannot be undone.','danger')}</div></section>})()}
 {tab==='modules'&&access&&submoduleGroups.map(group=>(<Table key={group.key} heading={group.label} empty="No module access data." rows={group.modules.filter(m=>m.key in dependencies).flatMap(m=>{const parentRow={key:m.key,name:m.label,plan:access.included.includes(m.key)?'Included':'Excluded',override:m.key in access.overrides?access.overrides[m.key]?'Enabled':'Disabled':'Inherited',effective:access.blocked.includes(m.key)?'Unavailable':access.modules.includes(m.key)?'Enabled':'Disabled',requires:dependencies[m.key].join(', ')||'—'};const parentEff=access.modules.includes(m.key);return [parentRow,...m.submodules.map(s=>({key:s.key,name:'↳ '+s.label,plan:parentRow.plan,override:s.key in access.overrides?access.overrides[s.key]?'Enabled':'Disabled':'Inherited',effective:access.blocked.includes(s.key)?'Unavailable':access.modules.includes(s.key)?'Enabled':parentEff?'Disabled':'Unavailable',requires:m.key}))]})} only={['name','plan','override','effective','requires']} buttons={row=>{const k=String(row.key||'');const parent=k.includes(':')?k.split(':')[0]:k;return core.includes(parent)?<span className="muted">Required</span>:<ModuleToggle row={row} busy={busy} onSet={mode=>override(k,mode)}/>}}/>))}
 {tab==='subscription'&&<><section className="panel"><div className="panel-head"><h2>Subscription terms</h2></div>{data.terms?<Table rows={[{...data.terms,startedAt:company.startedAt,expiresAt:company.expiresAt}]} empty="No subscription terms."/>:<div className="empty"><strong>No active terms</strong><span>Assign a published plan version to this company.</span></div>}</section><section className="panel"><div className="panel-head"><h2>Change or renew</h2></div><div className="stack">{data.versions?.filter(v=>String(v.state)==='PUBLISHED').map(v=>{const t=JSON.parse(String(v.terms||'{}'));return <div key={String(v.id||'')} className="row" style={{justifyContent:'space-between',padding:'12px 0',borderBottom:'1px solid var(--line)'}}><div><b>{String(v.planKey||'')}</b> <span className="muted">· {fmtDate(String(v.created||''))} · INR {String((t as Record<string,unknown>).monthlyPrice||0)} monthly / {String((t as Record<string,unknown>).annualPrice||0)} annually</span></div>{btn('assign','Assign '+String(v.planKey||''),{mode:['PENDING_PAYMENT','TRIAL','COMPLIMENTARY'],cycle:['MONTHLY','ANNUAL']},{target:String(v.id||'')},'Replaces the current period immediately. Pending payment blocks ERP access. No proration.','primary')}</div>})||<p className="muted">No published plan versions available.</p>}</div>{company.subscription? <div style={{marginTop:16}}>{btn('cancel','Cancel subscription',undefined,undefined,'Cancels the current subscription period.','danger')}</div>:null}</section></>}
{tab==='backup'&&(()=>{const held=isOn(company.held);const requested=isOn(company.requested);const steps=[{label:'Backup',desc:company.backupId?'Verified package':'Not captured',state:company.backupId?'done':'idle',icon:Database},{label:'Hold',desc:held?'Active hold':'No hold',state:held?'warn':'idle',icon:ShieldCheck},{label:'Review',desc:company.purgeAfter?fmtDate(String(company.purgeAfter)):'Unscheduled',state:company.purgeAfter?'info':'idle',icon:CalendarClock},{label:'Deletion',desc:requested?'Requested':'Not requested',state:requested?'bad':'idle',icon:AlertTriangle}];return <section className="panel"><div className="panel-head"><h2>Backup and retention</h2><Badge value={held?'Hold on':'Hold off'}/></div><div className="meta"><span className="meta-chip">Verified package <b>{show(company.backupId||'Unavailable')}</b></span><span className="meta-chip">Earliest review (UTC) <b>{show(company.purgeAfter||'Unscheduled')}</b></span><span className="meta-chip">Status <b>{show(company.status)}</b></span></div><p className="muted" style={{margin:'0 0 14px'}}>Purge is disabled. Recovery remains available according to the retention policy.</p><div className="row">{String(company.status)==='ARCHIVED'?btn('restore','Verify and recover',undefined,undefined,'Restores access after verification.','primary'):btn('backup','Queue backup',undefined,undefined,'Queues a backup job for this company.','primary')}{held?btn('release','Release hold'):btn('hold','Place hold')}{!requested&&!held&&String(company.status)!=='ARCHIVED'?btn('archive','Request deletion',{authority:''},undefined,'Record owner authority. Access stops immediately. Recovery remains available for at least six calendar months after verification. Future deletion is irreversible.','danger'):null}{requested&&String(company.status)==='SUSPENDED'?btn('cancelArchive','Cancel request'):null}</div><div className="retention-flow">{steps.map(st=>{const Icon=st.icon;return <div key={st.label} className={'retention-step '+st.state}><span className="retention-dot"><Icon size={15}/></span><div><b>{st.label}</b><span>{st.desc}</span></div></div>})}</div><p className="muted" style={{margin:'12px 0 0',fontSize:12}}>Deletion requests stop access immediately; recovery stays available for at least six calendar months after verification. Purge is never executed from this console.</p></section>})()}
 </>}
 {company&&tab==='dashboard'&&data.summary?<CompanySnapshot summary={data.summary}/>:null}
 {page!=='dashboard'&&page!=='billing'&&!(company&&tab==='dashboard')&&<Tiles data={data.summary}/>}
{page==='billing'&&data.summary&&<><div className="kpi-grid" style={{marginBottom:18}}><KpiCard tone="green" label="Verified Receipts" value={inr(data.summary.receiptsINR)} sub="Collected payments" icon={IndianRupee}/><KpiCard tone="amber" label="Outstanding" value={inr(data.summary.outstandingINR)} sub="Pending payments" icon={Wallet}/><KpiCard tone="blue" label="Contracted MRR" value={inr(data.summary.contractedMrrINR)} sub="Monthly recurring revenue" icon={TrendingUp}/><KpiCard tone="red" label="Open Tickets" value={show(data.summary.openTickets)} sub="Support queue" icon={Headset}/></div><div className="charts-grid"><RevenueSplitChart summary={data.summary}/><SubscriptionChart summary={data.summary}/><StatusMixChart summary={data.summary}/><OperationsChart summary={data.summary}/></div></>}
 {page==='dashboard'&&<><PlatformDashboard summary={data.summary} usage={data.usage} revenueTrend={data.revenueTrend}/><div className="dashboard-tables"><Table rows={data.recent} heading="Recent companies" empty="No companies have been created yet."/><Table rows={data.tickets} heading="Recent tickets" empty="No support tickets."/><Table rows={data.renewals} heading="Upcoming renewals" empty="No upcoming renewals."/><Table rows={data.pending} heading="Pending registrations" empty="No pending registrations."/></div>{!!data.usage?.length&&<Table rows={data.usage} heading="Last measured usage" empty="No usage measurements available."/>}</>}
 {data.resources&&page==='health'&&<Tiles data={data.resources}/>}
 {page==='profile'&&<PlatformProfile actor={data.actor||{}}/>}
 {page==='password'&&<section className="panel"><div className="panel-head"><h2>Password</h2></div><p className="muted" style={{marginTop:0}}>Update your platform administrator password. All active platform sessions will be revoked after a password change.</p>{btn('password','Change password',{currentPassword:'',newPassword:''},undefined,'Use a strong password you do not reuse elsewhere.','primary')}</section>}
 {page==='settings'&&<section className="panel"><div className="panel-head"><h2>Registration policy</h2></div><p className="muted" style={{marginTop:0}}>Control whether new company registration requests are accepted from the public site.</p>{btn('configure','Update registration policy',{value:['open','closed']},undefined,'Choose open or closed.','primary')}</section>}
 {page==='audit'&&<><Table rows={data.sessions} heading="Platform sessions" empty="No active platform sessions."/>{<section className="panel"><div className="panel-head"><h2>Session control</h2></div><p className="muted" style={{marginTop:0}}>Revoke all active sessions for your platform administrator account.</p>{btn('revokePlatform','Revoke all my sessions',undefined,undefined,'This signs you out everywhere.','danger')}</section>}</>}
 {page==='backups'&&<section className="panel"><div className="panel-head"><h2>Backup schedule</h2></div><div className="meta"><span className="meta-chip">Automatic interval (days) <b>{String(data.policy?.[0]?.value??'—')}</b></span></div><p className="muted">Set to 0 to disable automatic scheduling. Retention reviews are dry-run only; no permanent deletion is performed here.</p>{btn('schedule','Edit backup interval',{value:['0','1','7']},undefined,'Automatic interval in days. 0 disables automatic scheduling.','primary')}</section>}
 {(companyList||page==='billing'||page==='audit')&&<form className="toolbar" onSubmit={e=>{e.preventDefault();const fd=new FormData(e.currentTarget);const p=new URLSearchParams(filter);['q','plan','status','from'].forEach(k=>{const v=String(fd.get(k)||'').trim();if(v)p.set(k,v);else p.delete(k)});p.delete('page');router.push('?'+p.toString())}}>
  <label>Search<input name="q" placeholder={page==='audit'?'Action, actor, or reason':'Company name, code, or email'} defaultValue={params.get('q')||''}/></label>
  {page!=='audit'&&<><label>Plan<input name="plan" placeholder="Plan key" defaultValue={params.get('plan')||''}/></label><label>Status<input name="status" placeholder="Status" defaultValue={params.get('status')||''}/></label></>}
  {page==='billing'&&<label>From<input type="date" name="from" defaultValue={params.get('from')||''}/></label>}
  <div className="actions"><button className="primary" type="submit">Apply filters</button>{filter&&<NavigationLink className="button" href={base+path.join('/')}>Clear</NavigationLink>}</div>
 </form>}
 {companyList&&!!data.rows?.length&&<div className="row" style={{margin:'8px 0 14px'}}><button onClick={()=>{
 const keys=Object.keys(data.rows?.[0]||{}).filter(k=>!['id','companyId','adminId','subscriptionId','versionId','terms','metrics','draft','backupId'].includes(k))
 const csv=[keys,...data.rows!.map(r=>keys.map(k=>String(r[k]??'')))].map(row=>row.map(v=>'"'+v.replace(/^[\s=+@-]/,"'$&").replaceAll('"','""')+'"').join(',')).join('\n')
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download=page+'-export.csv';a.click();URL.revokeObjectURL(a.href)
 }}>Export current page (CSV)</button><span className="muted">Exports the currently loaded page only.</span></div>}
 {page==='plans'?<div className="plan-stack">{!data.rows?.length&&<section className="panel"><div className="empty"><strong>No plan versions</strong><span>Create a draft plan version to get started.</span></div></section>}{data.rows?.map(v=>{
 const t=JSON.parse(String(v.terms||'{}')) as Record<string,unknown>
 const modules=(()=>{try{return JSON.parse(String(t.modulesJson||'[]')) as string[]}catch{return []}})()
 const termChips=[['userLimit','Users'],['warehouseLimit','Warehouses'],['projectLimit','Projects'],['storageLimitMb','Storage MB'],['ocrPageLimit','OCR pages'],['trialDays','Trial days'],['supportTier','Support']].filter(([k])=>t[k]!=null&&t[k]!=='')
 return <section key={String(v.id||'')} className="panel plan-card">
  <div className="plan-head"><div className="plan-title"><span className="plan-mark"><Layers size={18}/></span><div><h2>{ucwords(v.planKey||'Plan')}</h2><p>{String(t.name||'Plan version')}{t.tagline?' · '+String(t.tagline):''}</p></div></div><div className="row" style={{marginLeft:'auto'}}><Badge value={v.state}/><span className="muted" style={{fontSize:11.5}}>{fmtDate(String(v.created||''))}</span></div></div>
  <div className="plan-prices"><div className="plan-price"><span>Monthly</span><strong>{inr(t.monthlyPrice)}</strong></div><div className="plan-price"><span>Annual</span><strong>{inr(t.annualPrice)}</strong></div><div className="plan-price"><span>GST</span><strong>{String(t.gstPercent??0)}%</strong></div><div className="plan-price"><span>Currency</span><strong>{String(t.currency||'INR')}</strong></div></div>
  {!!termChips.length&&<div className="plan-chips">{termChips.map(([k,l])=><span key={k} className="plan-chip"><b>{l}</b>{String(t[k])}</span>)}</div>}
  {!!modules.length&&<div className="plan-modules">{modules.map(m=><span key={m} className="plan-module">{titleize(m)}</span>)}</div>}
  <div className="row plan-actions">{btn('draft','Revise',Object.fromEntries(Object.keys(planFields).map(k=>[k,k==='modules'?modules.join(','):String(t[k]??'')])),undefined,'Create a new draft from this version.')}{String(v.state)==='DRAFT'&&btn('publish','Publish',{},{target:String(v.id||'')},'Publish this plan version.','primary')}{String(v.state)!=='ARCHIVED'&&btn('archivePlan','Archive version',{},{target:String(v.id||'')},'Archive this version.','danger')}</div>
 </section>
})}</div>:['website','branding','content'].includes(page)?<div className="content-stack">{!data.rows?.length&&<section className="panel"><div className="empty"><strong>No content entries</strong><span>This section has no editable entries.</span></div></section>}{data.rows?.map(row=>{
 const draft=row.draft as Row|undefined
 return <section key={String(row.contentKey||'')} className="panel content-card"><div className="content-card-head"><span className="content-key"><span className="content-dot"/>{String(row.contentKey||'')}</span>{draft?<Badge value="Draft"/>:<Badge value="Published"/>}<div className="row" style={{marginLeft:'auto'}}>{btn('save','Edit draft',{body:String(draft?.contentValue||row.contentValue||'')},{target:String(row.contentKey||'')},'Save a draft. Publishing makes it live.','primary')}{draft&&btn('publishContent','Publish',String(row.contentKey||'').startsWith('legal.')?{confirm:''}:{},{target:String(row.contentKey||''),version:String(draft.id||'')},String(row.contentKey||'').startsWith('legal.')?'For legal pages type OWNER REVIEWED after approval.':'Publish this draft to the live site.')}</div></div><p className="content-value">{String(row.contentValue||'')||'No content yet.'}</p>{draft&&<div className="content-draft"><span className="content-draft-label">Draft preview</span><p>{String(draft.contentValue||'')}</p></div>}</section>
})}</div>:<Table rows={data.rows} only={companyList?['name','code','status','plan','subscription','adminEmail','expiresAt']:page==='registrations'?['companyName','projectName','companyCode','adminName','email','planKey','status','createdAt']:page==='modules'?['name','requires','core','available','companies','plans']:undefined} buttons={companyList||['support','billing','demos','enquiries','registrations','modules'].includes(page)?rowButtons:undefined} empty={page==='audit'?'No audit events match the current filter.':'No records found for this view.'}/>}
{!!data.rows&&(num>1||data.rows.length===20)&&<nav className="row" style={{marginTop:14}}>{num>1&&<NavigationLink className="button" href={link(num-1)}>Previous</NavigationLink>}<span className="muted">Page {num}</span>{data.rows.length===20&&<NavigationLink className="button" href={link(num+1)}>Next</NavigationLink>}</nav>}
 </>}
 </>}
 </main>
<dialog ref={dialog} onClose={()=>setControl(undefined)}>{control&&<form method="dialog" onSubmit={e=>{e.preventDefault();submit(new FormData(e.currentTarget))}}><h2>{control.label}</h2>{control.hint?<p>{control.hint}</p>:<p>Confirm this action. A reason is recorded in the audit log.</p>}{Object.entries(control.fields||{}).map(([key,value])=>key==='mode'&&Array.isArray(value)?<div key={key} className="field-block"><span className="field-label">{human(key)}</span><div className="mode-toggle">{value.filter(v=>v!=='inherit').map(v=><label key={v} className={'mode-option '+v}><input type="radio" name={key} value={v} defaultChecked={value[0]===v}/>{v==='enable'?<CheckCircle2 size={16}/>:<AlertTriangle size={16}/>}<span>{v==='enable'?'Enable':'Disable'}</span></label>)}</div>{value.includes('inherit')&&<label className="mode-inherit"><input type="radio" name={key} value="inherit" defaultChecked={value[0]==='inherit'}/>Use plan default (inherit)</label>}</div>:<label key={key}>{human(key)}{Array.isArray(value)?<select name={key} defaultValue={value[0]}>{value.map(v=><option key={v} value={v}>{v}</option>)}</select>:['body','modules','reason'].includes(key)?<textarea rows={5} name={key} required defaultValue={String(value)}/>:key.toLowerCase().includes('password')?<PasswordInput name={key} autoComplete="new-password" required={key!=='scheduled'} defaultValue={String(value)}/>:<input name={key} type={key==='scheduled'?'datetime-local':'text'} inputMode={key.toLowerCase().includes('price')||key.toLowerCase().includes('percent')||key.toLowerCase().includes('limit')||key.toLowerCase().includes('days')?'decimal':undefined} autoComplete="off" required={key!=='scheduled'} defaultValue={String(value)}/>}</label>)}
 {company&&<label>Type {String(company.code||'')} to confirm<input name="confirm" required autoComplete="off" placeholder={String(company.code||'')}/></label>}
 <label>Reason<textarea name="reason" maxLength={400} required rows={3} placeholder="Why are you making this change?"/></label><div className="dialog-actions"><button type="button" onClick={()=>dialog.current?.close()}>Cancel</button><button className="primary" disabled={busy}>{busy?'Working…':'Confirm'}</button></div></form>}</dialog>
 <dialog ref={resetDialog} onClose={()=>{if(resetDone){setReset(null);setMessage('')}}}>{reset&&<form method="dialog" onSubmit={async e=>{e.preventDefault();setResetError('');if(resetForm.password.length<8){setResetError('Password must be at least 8 characters.');return} if(resetForm.password!==resetForm.confirm){setResetError('Passwords do not match.');return} setResetBusy(true);try{const res=await fetch('/api/auth/reset-password',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({token:reset.token,password:resetForm.password})});const out=await res.json().catch(()=>({}));if(!res.ok)throw Error(typeof out.error==='string'?out.error:'Could not reset password');setResetDone(true);setMessage('Company password updated for '+reset.company+'. The company administrator can sign in with the new password.');setResetForm({password:'',confirm:''});}catch(err){setResetError(err instanceof Error?err.message:'Could not reset password')}finally{setResetBusy(false)}}}><h2>Reset company password</h2><p>Set a new password for <b>{reset.company}</b>. This uses the one-time reset authorization (expires in 15 minutes). Existing company sessions were revoked.</p>{resetDone?<div className="notice" style={{display:'block'}}><p style={{margin:0}}>Password updated successfully.</p></div>:<><label>New password<PasswordInput name="password" required minLength={8} autoComplete="new-password" value={resetForm.password} onChange={e=>setResetForm(f=>({...f,password:e.target.value}))} placeholder="At least 8 characters"/></label><label>Confirm new password<PasswordInput name="confirm" required minLength={8} autoComplete="new-password" value={resetForm.confirm} onChange={e=>setResetForm(f=>({...f,confirm:e.target.value}))} placeholder="Re-enter new password"/></label>{resetError&&<p role="alert" className="notice error" style={{marginTop:10}}>{resetError}</p>}</>}{!resetDone&&<p className="muted" style={{marginTop:8,fontSize:12}}>The company administrator will use this new password on the company sign-in page.</p>}<div className="dialog-actions"><button type="button" onClick={()=>{resetDialog.current?.close();if(resetDone){setReset(null);setMessage('')}}}>{resetDone?'Close':'Cancel'}</button>{!resetDone&&<button className="primary" disabled={resetBusy}>{resetBusy?'Updating…':'Update password'}</button>}</div></form>}</dialog>
 </>
}
