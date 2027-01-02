import {NextRequest,NextResponse} from 'next/server'
import {safeRequest,tenantActor,platformActor,cookie} from '@/lib/session'
import {Rejection,failure} from '@/lib/controlDb'
import {PAGE_ROUTE_RULES,matchRule} from '@/lib/routePermissions'
import {submoduleKeyForPage} from '@/lib/modules'
import {can} from '@/lib/rbac'
import {rateLimit} from '@/lib/rateLimit'

const publicPaths=['/','/login','/forgot-password','/reset-password','/features','/pricing','/register','/industries','/demo','/about','/support','/contact','/super-admin/login','/robots.txt','/sitemap.xml','/icon.svg','/brand-icon.svg','/apple-icon.png','/favicon.ico','/manifest.webmanifest','/sw.js','/offline.html','/pwa-192.png','/pwa-512.png','/pwa-maskable-512.png','/api/auth/login','/api/auth/forgot-password','/api/auth/reset-password','/api/public/contact','/api/public/demo','/api/public/content','/api/public/register','/api/platform/login','/api/platform/mfa','/api/platform/cron/recovery','/api/ocr/process']
const aliases:Record<string,string>={overview:'dashboard',admins:'audit',tickets:'support',pricing:'plans',payments:'billing',invoices:'billing',revenue:'billing',databases:'health',usage:'health',retention:'backups',announcements:'branding'}
const tenantAliases:Record<string,string>={
 '/stockadjustment':'/stock-adjustment',
 '/stock-adjustments':'/stock-adjustment',
 '/purchaseorders':'/po',
 '/purchase-orders':'/po',
 '/purchaseorder':'/po',
 '/materialissue':'/stock-issues',
 '/materialissues':'/stock-issues',
 '/stockissue':'/stock-issues',
 '/stockissues':'/stock-issues',
 '/upload-receipt':'/grn',
 '/goodsreceipt':'/grn',
 '/goodsreceiptnote':'/grn',
}
export async function proxy(r:NextRequest){
 const p=r.nextUrl.pathname
 const redirect=(url:string)=>NextResponse.redirect(new URL(url,r.url))
 const platform=p.startsWith('/super-admin/')||p.startsWith('/api/platform/')
 const api=p.startsWith('/api/')
 try{
  safeRequest(r)
  if([...r.headers.keys()].some(k=>/^x-(user-|company-|tenant-|portal$|database)/i.test(k)))return NextResponse.json({error:'Untrusted identity headers'},{status:403})
  if(api&&!(await rateLimit('api:'+(r.headers.get('x-forwarded-for')?.split(',')[0]?.trim()||'unknown'),900,60000)).ok)return NextResponse.json({error:'Too many requests'},{status:429})
  if(p==='/superadmin'||p==='/super-admin')return redirect('/super-admin/dashboard')
  if(p.startsWith('/superadmin/')){
   const leaf=p.slice(12)
   return redirect('/super-admin/'+(Object.hasOwn(aliases,leaf)?aliases[leaf]:leaf)+r.nextUrl.search)
  }
  if(!api&&!platform){
   const canon = tenantAliases[p.toLowerCase()]
   if(canon) return redirect(canon + r.nextUrl.search)
  }
  if(!publicPaths.includes(p)&&!p.startsWith('/legal/')){
   // Allow /access-denied through for authenticated users without module check (prevents redirect loops)
   if(p===('/access-denied')){
    const userCookie = r.cookies.has(cookie(platform?'platform':'tenant'));
    if(!userCookie)return redirect(platform?'/super-admin/login':'/login');
    return NextResponse.next();
   }
   if(api){
    if(/^\/api\/(migrate|admin\/(companies|backups|website|cost-settings|metrics|ocr-settings)|platform\/(admins|audit-logs))(\/|$)/.test(p))return NextResponse.json({error:'Not found'},{status:404})
    if(!r.cookies.has(cookie(platform?'platform':'tenant')))return NextResponse.json({error:'Sign in required'},{status:401})
   }else if(platform)await platformActor(r)
   else{
    const c=await tenantActor(r)
    const rule=matchRule(p,PAGE_ROUTE_RULES)
    const profile=p==='/company-settings'&&r.nextUrl.searchParams.get('tab')==='profile'
    // Forced password change must stay reachable for every authenticated user.
    const subKey=submoduleKeyForPage(p,r.nextUrl.search)
    const routeModuleKey=p.split('/')[1] || undefined;
    // Determine denial reason based on which check failed
    let reason: 'module-disabled' | 'feature-disabled' | 'insufficient-permissions' | 'expired-subscription' | 'restricted-project' | 'unknown' = 'unknown';
    if(p!=='/change-password'){
      if(!rule) reason = 'insufficient-permissions';
      else if(rule.platformOnly) reason = 'insufficient-permissions';
      else if(!profile&&!can(c.user,rule.page)) reason = 'insufficient-permissions';
      else if(rule.moduleKey&&!c.modules.includes(rule.moduleKey)) reason = 'module-disabled';
      else if(subKey&&!c.modules.includes(subKey)) reason = 'module-disabled';
      else reason = 'insufficient-permissions';
    }
    if(p!=='/change-password'&&(!rule||rule.platformOnly||(!profile&&!can(c.user,rule.page))||(rule.moduleKey&&!c.modules.includes(rule.moduleKey))||(subKey&&!c.modules.includes(subKey)))){
       // Redirect to access-denied page with determined reason and original URL instead of plain text
       const url = new URL('/access-denied', r.url);
       url.searchParams.set('reason', reason);
       url.searchParams.set('originalUrl', p);
       if (routeModuleKey) url.searchParams.set('moduleKey', routeModuleKey);
       return redirect(url.toString());
     }
   }
  }
  const res=NextResponse.next()
  if(api||!publicPaths.includes(p))res.headers.set('Cache-Control','private, no-store')
  return res
 }catch(e){
  if(api||!(e instanceof Rejection)||e.message==='Invalid origin')return failure(e)
  if(e.status===428)return redirect('/change-password')
  return redirect(platform?'/super-admin/login':'/login')
 }
}
export const config={matcher:['/((?!_next/static|_next/image|_next/webpack-hmr).*)']}

