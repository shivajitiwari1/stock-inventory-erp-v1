import {notFound} from 'next/navigation'
import CompanyAccount from '@/components/CompanyAccount'
export default async function Settings({searchParams}:{searchParams:Promise<{tab?:string}>}){
 const {tab='company'}=await searchParams
 if(!['profile','subscription','usage','company'].includes(tab))notFound()
 return <CompanyAccount key={tab} tab={tab}/>
}

