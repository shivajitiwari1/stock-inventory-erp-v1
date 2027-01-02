export const groups:[string,...[string,string][]][]=[
  ['Dashboard',['dashboard','Dashboard']],
  ['Companies',['companies','All Companies'],['registrations','Registration Requests'],['projects','Project Requests'],['suspended','Suspended Companies'],['archived','Archived Companies']],
  ['Module Management',['modules','Available Modules'],['access','Company Module Access']],
  ['Subscriptions & Pricing',['plans','Subscription Plans'],['subscriptions','Company Subscriptions'],['billing','Payments & Billing']],
  ['Customer Support',['support','Support Tickets'],['demos','Demo Requests'],['enquiries','Customer Enquiries']],
  ['Website Management',['website','Landing Page'],['branding','Branding & Content'],['content','FAQs & Legal Pages']],
  ['Platform Settings',['settings','General Settings'],['audit','Security & Audit Logs'],['backups','Backup & Retention'],['health','System Health']],
  ['Notifications',['notifications','Notification Management']]
]
export const leaves=groups.flatMap(([, ...items])=>items) as readonly (readonly [string,string])[]
export const tabs:Record<string,string>={overview:'Overview',dashboard:'Company Dashboard',modules:'Modules',subscription:'Subscription',security:'Security',backup:'Backup & Retention'}
export function title(path:string){
 return leaves.find(([k])=>k===path)?.[1]??(path==='profile'?'Platform profile':path==='password'?'Change Password':'')
}
export const actions:Record<string,string[]>={
 registrations:['approve','reject','clarify'],modules:['global'],plans:['draft','publish','archivePlan'],billing:['verify','rejectPayment'],
 support:['reply','note','transition'],enquiries:['contact'],demos:['contact'],website:['save','publishContent'],branding:['save','publishContent'],content:['save','publishContent'],
 settings:['configure'],backups:['schedule'],audit:['revokePlatform'],password:['password'],
 'company/modules':['override'],'company/subscription':['assign','cancel'],'company/security':['suspend','reactivate','revoke','reset','deleteCompany'],
 'company/backup':['backup','archive','hold','release','restore','cancelArchive']
}

