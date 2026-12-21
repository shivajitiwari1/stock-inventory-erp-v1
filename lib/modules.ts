export const dependencies:Record<string,string[]>={
 dashboard:[],masters:[],users:[],backup:[],support:[],notifications:[],approvals:[],warehouses:['masters'],inventory:['warehouses'],suppliers:['masters'],
 mreq:['inventory','approvals'],pr:['masters','approvals'],rfq:['pr','suppliers'],po:['suppliers','approvals'],grn:['inventory','po','approvals'],
 mrn:['grn'],'gate-entry':['po'],quality:['grn'],mis:['inventory'],mrtn:['mis'],transfers:['inventory'],adjustments:['inventory','approvals'],
 counts:['adjustments'],'purchase-returns':['grn'],invoices:['grn'],dmr:['grn'],reports:['inventory'],ocr:['mrn']
}
export const core=['dashboard','masters','users','backup','support','approvals','warehouses','inventory']
export function effective(included:string[],overrides:Record<string,boolean>,blocked:string[]){
 const enabled=(key:string):boolean=>core.includes(key)||(!blocked.includes(key)&&(overrides[key]??included.includes(key))&&dependencies[key].every(enabled))
 return Object.keys(dependencies).filter(enabled)
}


/** Platform module toggles grouped exactly like the company sidebar menu. */
export const moduleGroups: Array<{ key: string; label: string; modules: string[] }> = [
  { key: 'dashboard', label: 'Dashboard', modules: ['dashboard'] },
  { key: 'approvals', label: 'My Approvals', modules: ['approvals'] },
  { key: 'procurement', label: 'Procurement', modules: ['mreq', 'pr', 'rfq', 'po', 'purchase-returns'] },
  { key: 'receipts', label: 'Material Receipts', modules: ['gate-entry', 'grn', 'mrn', 'quality'] },
  { key: 'inventory', label: 'Inventory & Warehouses', modules: ['warehouses', 'inventory', 'transfers', 'adjustments', 'counts'] },
  { key: 'issues', label: 'Material Issues & Returns', modules: ['mis', 'mrtn'] },
  { key: 'documents', label: 'Document Management', modules: ['ocr'] },
  { key: 'invoices', label: 'Supplier Invoices', modules: ['invoices'] },
  { key: 'dmr', label: 'DMR Register', modules: ['dmr'] },
  { key: 'reports', label: 'Reports & MIS', modules: ['reports'] },
  { key: 'masters', label: 'Master Data', modules: ['masters', 'suppliers'] },
  { key: 'admin', label: 'Administration', modules: ['users', 'backup'] },
  { key: 'account', label: 'Account', modules: ['support', 'notifications'] },
];
