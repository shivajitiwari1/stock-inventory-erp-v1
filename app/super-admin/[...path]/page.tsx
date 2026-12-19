import {notFound} from 'next/navigation'
import {title,tabs} from '@/lib/platformMenu'
import Panel from '@/components/PlatformPanel'
export default async function Page({params,searchParams}:{params:Promise<{path:string[]}>,searchParams:Promise<Record<string,string>>}){
 const {path}=await params
 if(!title(path[0])||path.length>3||(path.length>1&&path[0]!=='companies')||path[2]&&!Object.hasOwn(tabs,path[2]))notFound()
 const filter=new URLSearchParams(await searchParams).toString()
 return <Panel key={path.join('/')+filter} path={path} filter={filter}/>
}

