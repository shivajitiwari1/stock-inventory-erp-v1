import { TENANT_MENU } from './menu';
import { matchRule, PAGE_ROUTE_RULES } from './routePermissions';

export const dependencies:Record<string,string[]>={
  dashboard:[],masters:[],users:[],backup:[],support:[],notifications:[],approvals:[],warehouses:['masters'],inventory:['warehouses'],suppliers:['masters'],
  mreq:['inventory','approvals'],pr:['masters','approvals'],rfq:['pr','suppliers'],po:['suppliers','approvals'],grn:['inventory','po','approvals'],
  mrn:['grn'],'gate-entry':['po'],quality:['grn'],mis:['inventory'],mrtn:['mis'],transfers:['inventory'],adjustments:['inventory','approvals'],
  counts:['adjustments'],'purchase-returns':['grn'],invoices:['grn'],dmr:['grn'],reports:['inventory'],ocr:['mrn']
}
export const core=['dashboard','masters','users','backup','support','approvals','warehouses','inventory','notifications']
export function effective(included:string[],overrides:Record<string,boolean>,blocked:string[]){
 const enabled=(key:string):boolean=>core.includes(key)||(!blocked.includes(key)&&(overrides[key]??included.includes(key))&&dependencies[key].every(enabled))
 return Object.keys(dependencies).filter(enabled)
}


/**
 * Platform module toggles derived from the company sidebar (TENANT_MENU) and
 * the same route -> module rules the sidebar uses. One registry, so a new menu
 * item or module automatically appears in Super Admin with the same name,
 * grouping and order.
 */
export const moduleGroups: Array<{ key: string; label: string; modules: string[] }> = (() => {
  const groups = TENANT_MENU.map((g) => ({
    key: g.key,
    label: g.label,
    modules: [...new Set(
      g.items
        .map((i) => matchRule(i.href.split('?')[0], PAGE_ROUTE_RULES)?.moduleKey)
        .filter((k): k is string => Boolean(k))
    )],
  })).filter((g) => g.modules.length > 0);
  const seen = new Set(groups.flatMap((g) => g.modules));
  const leftovers = Object.keys(dependencies).filter((k) => !seen.has(k));
  if (leftovers.length) groups.push({ key: 'system', label: 'Other Modules', modules: leftovers });
  return groups;
})();
