import MasterCrud from '@/components/MasterCrud'
import {notFound} from 'next/navigation'
const screens:Record<string,[string,...string[]]>={
 categories:['Material Categories','name'],brands:['Brands','name'],uoms:['Units of Measure','code','name','conversion'],
 departments:['Departments','code','name'],projects:['Projects','code','name','siteAddress','city','state'],
 branches:['Branches','code','name','address','city','state','pincode','gstin'],taxes:['Tax Configuration','code','name','ratePercent','cgstPercent','sgstPercent','igstPercent'],
 bins:['Bins / Locations','code','name'],cost_centres:['Cost Centres','code','name'],financial_years:['Financial Years','code','name'],
 'payment-terms':['Payment Terms','code','name','days'],'reason-codes':['Reason Codes','code','name','appliesTo']
}
export default async function Masters({searchParams}:{searchParams:Promise<{entity?:string}>}){
 const entity=((await searchParams).entity??'categories')
 if(typeof entity!=='string'||!Object.hasOwn(screens,entity))notFound()
 const [title,...keys]=screens[entity]
 return <MasterCrud key={entity} title={title} entity={entity} columns={[...keys,'status']} fields={keys.map(key=>({key,label:key.replace(/([A-Z])/g,' $1').replace(/^./,c=>c.toUpperCase()),type:/Percent$|days|conversion/.test(key)?'number':'text'}))}/>
}

