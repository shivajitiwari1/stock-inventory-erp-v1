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

