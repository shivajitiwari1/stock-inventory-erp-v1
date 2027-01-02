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
export interface SubmoduleDef { key: string; label: string; href: string }
export interface ModuleWithSubmodules { key: string; label: string; submodules: SubmoduleDef[] }
export interface SubmoduleGroupDef { key: string; label: string; modules: ModuleWithSubmodules[] }

/**
 * Submodule registry derived from the company sidebar (TENANT_MENU) — the
 * same single source of truth as moduleGroups. Every sidebar item that maps
 * to a module becomes a toggleable submodule keyed
 * "<moduleKey>:<href>" (e.g. "dmr:/dmr/import"), so Super Admin
 * enable/disable mirrors the company menu exactly, group by group.
 */
export const submoduleGroups: SubmoduleGroupDef[] = (() => {
  const groups: SubmoduleGroupDef[] = [];
  for (const g of TENANT_MENU) {
    const byModule = new Map<string, SubmoduleDef[]>();
    for (const item of g.items) {
      const mk = matchRule(item.href.split('?')[0], PAGE_ROUTE_RULES)?.moduleKey;
      if (!mk) continue;
      const subs = byModule.get(mk) ?? [];
      if (!subs.some((s) => s.href === item.href)) {
        subs.push({ key: `${mk}:${item.href}`, label: item.label, href: item.href });
      }
      byModule.set(mk, subs);
    }
    if (byModule.size) {
      groups.push({
        key: g.key,
        label: g.label,
        modules: [...byModule.entries()].map(([key, submodules]) => ({
          key,
          label: submodules.length > 1 ? g.label : submodules[0]?.label ?? key,
          submodules,
        })),
      });
    }
  }
  return groups;
})();

export const SUBMODULES: SubmoduleDef[] = submoduleGroups.flatMap((g) => g.modules.flatMap((m) => m.submodules));
export const SUBMODULE_KEYS = new Set(SUBMODULES.map((s) => s.key));
export function submoduleParent(key: string): string | null {
  const idx = key.indexOf(':');
  return idx > 0 ? key.slice(0, idx) : null;
}

/**
 * Submodule keys effectively enabled for a company: parent module must be
 * effective, submodule not explicitly disabled, and not globally blocked.
 * Default (inherit / no override) is enabled when the parent is.
 */
export function effectiveSubmodules(overrides: Record<string, boolean>, blocked: string[], effectiveModules: string[]): string[] {
  const parents = new Set(effectiveModules);
  return SUBMODULES
    .filter((s) => {
      const parent = submoduleParent(s.key);
      return parent !== null && parents.has(parent) && overrides[s.key] !== false && !blocked.includes(s.key);
    })
    .map((s) => s.key);
}

/** Other modules that would stop working. Submodule pages simply follow their parent. */
export function lostModules(current: string[], next: string[], changed: string): string[] {
  return current.filter((key) => key !== changed && !key.includes(':') && !next.includes(key));
}

function queryMatches(hrefQuery: string, actual: URLSearchParams): boolean {
  if (!hrefQuery) return true;
  const wanted = new URLSearchParams(hrefQuery);
  return [...wanted.entries()].every(([k, v]) => actual.get(k) === v);
}

/**
 * Resolve the submodule key for a page path (+ optional query string).
 * Longest href match wins so "/dmr" (register itself) does not shadow
 * "/dmr/import" and similar nested items.
 */
export function submoduleKeyForPage(pathname: string, search = ''): string | null {
  const actual = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  let best: SubmoduleDef | null = null;
  for (const sub of SUBMODULES) {
    const [hrefPath, hrefQuery = ''] = sub.href.split('?');
    if (pathname !== hrefPath && !pathname.startsWith(hrefPath + '/')) continue;
    if (!queryMatches(hrefQuery, actual)) continue;
    if (!best || sub.href.length > best.href.length) best = sub;
  }
  return best?.key ?? null;
}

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
