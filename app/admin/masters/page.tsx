import MasterCrud from '@/components/MasterCrud'
import {notFound} from 'next/navigation'
import {MASTER_ENTITIES} from '@/lib/masters'
const screens:Record<string,[string,...string[]]>={
 categories:['Material Categories','name'],brands:['Brands','name'],uoms:['Units of Measure','code','name','conversion'],
 departments:['Departments','code','name'],projects:['Projects','code','name','siteAddress','city','state'],
 branches:['Branches','code','name','address','city','state','pincode','gstin'],taxes:['Tax Configuration','code','name','ratePercent','cgstPercent','sgstPercent','igstPercent','effectiveFrom','effectiveTo','taxCategory'],
 bins:['Bins / Locations','code','name','warehouseId','locationId','binType'],
 'warehouse-locations':['Warehouse Locations','code','name','warehouseId','locationType'],
 'work-locations':['Work Locations','code','name','projectId','parentId','locationType'],
 cost_centres:['Cost Centres','code','name','projectId','departmentId','parentId','budgetReference'],financial_years:['Financial Years','code','name'],
 'payment-terms':['Payment Terms','code','name','days','termType','dueDateBasis','advancePercent','graceDays','reminderDays'],'reason-codes':['Reason Codes','code','name','appliesTo']
}
// Dependent dropdown sources per entity (fetched by MasterCrud via /api/<relation>).
const relationsByEntity:Record<string,Record<string,string>>={
 bins:{warehouseId:'warehouses',locationId:'masters/warehouse-locations'},
 'warehouse-locations':{warehouseId:'warehouses'},
 'work-locations':{projectId:'masters/projects',parentId:'masters/work-locations'},
 cost_centres:{projectId:'masters/projects',departmentId:'masters/departments',parentId:'masters/cost_centres'},
 material_types:{categoryId:'masters/categories'},
}
const selects:Record<string,string[]>={
 binType:['GENERAL','RECEIVING','QUARANTINE','DAMAGED','REJECTED','SCRAP','DISPATCH'],
 locationType:['STORAGE','RECEIVING','QUARANTINE','DAMAGED','REJECTED','SCRAP','DISPATCH'],
 taxCategory:['TAXABLE','NIL_RATED','EXEMPT','NON_GST','REVERSE_CHARGE'],
 termType:['ADVANCE','ON_DELIVERY','NET','MILESTONE','INSTALLMENT'],
 dueDateBasis:['INVOICE_DATE','BILL_RECEIPT_DATE','WORK_CERTIFICATION_DATE','CONTRACTUAL_DATE'],
}
// The form asks for what the server requires, plus these; demanding more made a first work location impossible (it needed a parent).
const alsoRequired:Record<string,string[]>={bins:['warehouseId'],taxes:['ratePercent'],'payment-terms':['days']}
const extraColumns:Record<string,string[]>={bins:['currentUsage']}
const humanize=(key:string)=>key.replace(/Id$/, '').replace(/_+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/\b(cgst|sgst|igst|gst)\b/gi, (w) => w.toUpperCase()).replace(/\bPercent$/, '%').replace(/^./, (c) => c.toUpperCase())
const choice=(v:string)=>{const s=v.replace(/_/g,' ').toLowerCase();return s.charAt(0).toUpperCase()+s.slice(1)}
export default async function Masters({searchParams}:{searchParams:Promise<{entity?:string}>}){
 const entity=((await searchParams).entity??'categories')
 if(typeof entity!=='string'||!Object.hasOwn(screens,entity))notFound()
 const [title,...keys]=screens[entity]
 return <MasterCrud key={entity} title={title} entity={entity} columns={[...keys,...(extraColumns[entity]??[]),'status']} fields={keys.map(key=>({
   key,
   label:key==='warehouseId'?'Warehouse':key==='locationId'?'Location':humanize(key),
   type:/Percent$|^days$|^graceDays$|conversion/.test(key)?'number':/^effective/.test(key)?'date':selects[key]?'select':'text',
   relation:relationsByEntity[entity]?.[key],
   options:selects[key]?.map(v=>({value:v,label:choice(v)})),
   optional:![...MASTER_ENTITIES[entity].required,...(alsoRequired[entity]??[])].includes(key),
 }))}/>
}
