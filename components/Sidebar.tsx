'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import NavigationLink from './NavigationLink';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  FiMenu, FiX, FiHome, FiPackage, FiBox, FiTrendingUp, FiUsers, FiActivity, FiBarChart, FiAlertCircle,
  FiLogOut, FiLogIn, FiSun, FiMoon, FiRepeat, FiFileText, FiBriefcase, FiBell, FiKey,
  FiSearch, FiCheckCircle, FiLayers, FiChevronDown, FiShield, FiGlobe, FiCreditCard, FiLifeBuoy,
  FiDatabase, FiSettings, FiTruck, FiClipboard, FiBook, FiTag, FiMapPin, FiUploadCloud, FiEye,
} from 'react-icons/fi';
import { useAuth } from './AuthContext';
import { useTheme } from './ThemeContext';
import { useSidebar } from './SidebarContext';
import InstallApp from './InstallApp';
import { PAGE_ROUTE_RULES, matchRule } from '@/lib/routePermissions';
import { submoduleKeyForPage } from '@/lib/modules';
import { TENANT_MENU, type IconKey, type MenuItemDef } from '@/lib/menu';
import PasswordInput from './PasswordInput';

type IconType = React.ComponentType<{ className?: string }>;

const ICONS: Record<IconKey, IconType> = {
  home: FiHome, building: FiBriefcase, creditCard: FiCreditCard, lifeBuoy: FiLifeBuoy, globe: FiGlobe, shield: FiShield,
  user: FiUsers, check: FiCheckCircle, briefcase: FiBriefcase, package: FiPackage, warehouse: FiBox, repeat: FiRepeat,
  fileText: FiFileText, barChart: FiBarChart, database: FiDatabase, settings: FiSettings, layers: FiLayers, users: FiUsers,
  search: FiSearch, upload: FiUploadCloud, alert: FiAlertCircle, truck: FiTruck, clipboard: FiClipboard, book: FiBook, tag: FiTag, mapPin: FiMapPin, bell: FiBell,
};

export const Sidebar: React.FC = () => {
  const [menuSearch, setMenuSearch] = useState('');
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [cpCurrentPassword, setCpCurrentPassword] = useState('');
  const [cpNewPassword, setCpNewPassword] = useState('');
  const [cpConfirm, setCpConfirm] = useState('');
  const [cpError, setCpError] = useState('');
  const [cpSuccess, setCpSuccess] = useState('');
  const [cpLoading, setCpLoading] = useState(false);
  const base = usePathname();
  const params = useSearchParams();
  const pathname = base + (base === '/admin/masters' ? '?entity=' + (params.get('entity') || 'categories') : base === '/company-settings' && params.get('tab') && params.get('tab') !== 'company' ? '?tab=' + params.get('tab') : '');
  const isActive = (path: string, item: MenuItemDef) => path === item.href;
  const [openGroup, setOpenGroup] = useState<string | null>(() => TENANT_MENU.find((g) => g.items.some((it) => isActive(pathname, it)))?.key ?? null);
  const { user, logout, canView } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { isOpen, isMobile, toggle, close } = useSidebar();
  const groups = TENANT_MENU;
  const brand = user?.company?.name || 'Stock ERP';
  const subtitle = 'Company Workspace · ' + (user?.company?.plan ?? '');
  const canSee = (item: MenuItemDef) => {
    if (!user) return false;
    const key = matchRule(item.href.split('?')[0], PAGE_ROUTE_RULES)?.moduleKey;
    if (key && !user.modules?.includes(key)) return false;
    const subKey = submoduleKeyForPage(item.href.split('?')[0], item.href.includes('?') ? item.href.slice(item.href.indexOf('?')) : '');
    if (subKey && !user.modules?.includes(subKey)) return false;
    if (item.permission?.page) return canView(item.permission.page);
    return true;
  };

  const searchTerm = menuSearch.trim().toLowerCase();
  const itemMatches = (item: MenuItemDef) =>
    !searchTerm || [item.label, item.href, ...(item.keywords ?? [])].some((t) => t.toLowerCase().includes(searchTerm));

  const visibleGroups = useMemo(() => groups
    .map((g) => ({ ...g, items: g.items.filter((it) => canSee(it) && itemMatches(it)) }))
    .filter((g) => g.items.length > 0), [groups, user, searchTerm]);

  // Auto-expand the group containing the active route (accordion).
  // Render-time adjustment (React docs pattern) instead of setState-in-effect.
  const [prevPathname, setPrevPathname] = useState(pathname);
  if (pathname !== prevPathname) {
    setPrevPathname(pathname);
    const active = groups.find((g) => g.items.some((it) => isActive(pathname, it)));
    if (active) setOpenGroup(active.key);
    else setOpenGroup((prev) => prev ?? groups[0]?.key ?? null);
  }

  const showLabel = (!isMobile && isOpen) || isMobile;
  const isGroupOpen = (key: string) => (searchTerm ? true : openGroup === key);
  const toggleGroup = (key: string) => setOpenGroup((prev) => (prev === key ? null : key));
  const onNavigate = () => { if (isMobile) close(); };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setCpError(''); setCpSuccess('');
    if (cpNewPassword.length < 10) { setCpError('New password must be at least 10 characters.'); return; }
    if (cpNewPassword !== cpConfirm) { setCpError('New passwords do not match.'); return; }
    setCpLoading(true);
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword: cpCurrentPassword, newPassword: cpNewPassword }),
      });
      const data = await res.json();
      if (!res.ok) setCpError(data.error || 'Failed to update password.');
      else {
        setCpSuccess('Password updated successfully!');
        setCpCurrentPassword(''); setCpNewPassword(''); setCpConfirm('');
        setTimeout(() => window.location.replace('/login'), 800);
      }
    } catch { setCpError('Something went wrong. Please try again.'); } finally { setCpLoading(false); }
  };

  const sidebarWidth = isMobile ? 'w-72' : isOpen ? 'w-72' : 'w-[84px]';
  const sidebarTranslate = isMobile ? (isOpen ? 'translate-x-0' : '-translate-x-full') : 'translate-x-0';
  const homeHref = '/dashboard';
  const initials = (user?.name || 'U').split(' ').filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  const inputCls = 'w-full px-3 py-2 text-sm rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-white/[0.04] text-gray-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-400/60';

  return (
    <>
      {isMobile && isOpen && <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-30 lg:hidden" onClick={close} />}
      <aside className={`erp-sidebar ${sidebarWidth} ${sidebarTranslate} print:hidden bg-white dark:bg-[#0a1322] border-r border-gray-200 dark:border-white/[0.07] transition-all duration-300 fixed h-screen overflow-hidden flex flex-col z-40`}>
        <div className={`shrink-0 border-b border-gray-200 dark:border-white/[0.07] ${showLabel ? 'px-4 py-4 flex items-center justify-between gap-3' : 'px-2 py-3 flex flex-col items-center gap-2.5'}`}>
          {showLabel ? (
            <NavigationLink href={homeHref} className="min-w-0 flex items-center gap-3 group" onNavigate={onNavigate}>
              <img src="/brand-icon.svg" alt="" className="h-10 w-10 shrink-0 rounded-xl shadow-[0_8px_18px_-6px_rgba(59,130,246,0.7)] ring-1 ring-white/20" />
              <span className="min-w-0">
                <span className="block text-[15px] font-bold text-gray-900 dark:text-slate-100 truncate leading-tight">{brand}</span>
                <span className="block text-[10.5px] text-gray-500 dark:text-slate-400 truncate mt-0.5">{subtitle}</span>
              </span>
            </NavigationLink>
          ) : (
            <NavigationLink href={homeHref} onNavigate={onNavigate} title={brand} className="grid h-10 w-10 place-items-center">
              <img src="/brand-icon.svg" alt={brand} className="h-10 w-10 rounded-xl shadow-[0_8px_18px_-6px_rgba(59,130,246,0.7)] ring-1 ring-white/20" />
            </NavigationLink>
          )}
          <button onClick={toggle} className="p-2 hover:bg-gray-100 dark:hover:bg-white/[0.07] rounded-lg text-gray-500 dark:text-slate-400 hover:text-gray-800 dark:hover:text-slate-200 shrink-0 transition-colors" aria-label={isOpen ? 'Collapse sidebar' : 'Expand sidebar'}>
            {isOpen ? <FiX className="w-4.5 h-4.5" /> : <FiMenu className="w-5 h-5" />}
          </button>
        </div>

        {showLabel && (
          <div className="px-3 pt-3 pb-1 shrink-0">
            <div className="relative">
              <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 dark:text-slate-500 pointer-events-none" />
              <input type="text" value={menuSearch} onChange={(e) => setMenuSearch(e.target.value)} placeholder="Search menu..."
                className="w-full pl-9 pr-8 py-2 text-[12.5px] rounded-xl border border-gray-200 dark:border-white/[0.09] bg-gray-50 dark:bg-white/[0.04] text-gray-900 dark:text-slate-100 placeholder-gray-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/35 focus:border-blue-400/50 transition-colors" />
              {menuSearch && <button onClick={() => setMenuSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-gray-400 hover:text-gray-600 dark:hover:text-slate-200" aria-label="Clear search"><FiX className="w-3.5 h-3.5" /></button>}
            </div>
          </div>
        )}

        <nav className="px-3 pt-2.5 pb-4 flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
          {showLabel ? (
            <div className="space-y-2.5">
              {visibleGroups.map((group) => {
                const open = isGroupOpen(group.key);
                const GroupIcon = ICONS[group.icon] || FiLayers;
                const groupActive = group.items.some((it) => isActive(pathname, it));
                return (
                  <div key={group.key}>
                    <button onClick={() => toggleGroup(group.key)} aria-expanded={open}
                      className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl transition-all ${groupActive ? 'bg-blue-50 dark:bg-white/[0.06] text-blue-700 dark:text-blue-100 ring-1 ring-blue-500/10 dark:ring-blue-400/15' : 'text-gray-700 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-white/[0.05]'}`}>
                      <span className={`grid h-7 w-7 place-items-center rounded-lg shrink-0 ${groupActive ? 'bg-blue-600/10 dark:bg-blue-400/15 text-blue-600 dark:text-blue-300' : 'bg-gray-100 dark:bg-white/[0.05] text-gray-500 dark:text-slate-400'}`}>
                        <GroupIcon className="w-[15px] h-[15px]" />
                      </span>
                      <span className="flex-1 text-left text-[12.5px] font-semibold tracking-wide truncate">{group.label}</span>
                      <FiChevronDown className={`w-4 h-4 shrink-0 text-gray-400 dark:text-slate-500 transition-transform duration-200 ${open ? '' : '-rotate-90'}`} />
                    </button>
                    {open && (
                      <div className="mt-2 mb-2 ml-[22px] pl-3 border-l border-gray-200 dark:border-white/[0.08] space-y-2">
                        {group.items.map((item) => {
                          const active = isActive(pathname, item);
                          return (
                            <NavigationLink key={`${group.key}-${item.href}-${item.label}`} aria-current={active ? 'page' : undefined} prefetch={false} href={item.href} onNavigate={onNavigate} title={item.label}
                              className={`flex items-center gap-2.5 rounded-lg pl-3 pr-3 py-2.5 transition-all ${active ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-[0_8px_18px_-8px_rgba(59,130,246,0.8)]' : 'text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-slate-100 hover:bg-gray-100 dark:hover:bg-white/[0.05]'}`}>
                              <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${active ? 'bg-white' : 'bg-gray-300 dark:bg-white/20'}`} />
                              <span className="truncate text-[12.5px]">{item.label}</span>
                            </NavigationLink>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
              {searchTerm && visibleGroups.length === 0 && <p className="px-2 py-6 text-center text-xs text-gray-400 dark:text-slate-500">No menu item found for “{menuSearch}”.</p>}
            </div>
          ) : (
            <div className="space-y-2">
              {visibleGroups.flatMap((g) => g.items).map((item) => {
                const ItemIcon = ICONS[item.icon] || FiFileText;
                const active = isActive(pathname, item);
                return (
                  <NavigationLink key={`rail-${item.href}-${item.label}`} aria-current={active ? 'page' : undefined} prefetch={false} href={item.href} onNavigate={onNavigate} title={item.label}
                    className={`flex items-center justify-center rounded-xl px-2 py-2.5 transition-all ${active ? 'bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-[0_8px_18px_-8px_rgba(59,130,246,0.8)]' : 'text-gray-600 dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-white/[0.06] hover:text-gray-900 dark:hover:text-slate-100'}`}>
                    <ItemIcon className="w-[19px] h-[19px] shrink-0" />
                  </NavigationLink>
                );
              })}
            </div>
          )}
        </nav>

        <div className="p-3 border-t border-gray-200 dark:border-white/[0.07] space-y-2 shrink-0">
          <button onClick={toggleTheme}
            className={`flex items-center w-full px-3 py-2.5 rounded-xl transition-colors gap-3 border ${showLabel ? '' : 'justify-center'} ${theme === 'dark' ? 'bg-amber-400/10 text-amber-300 border-amber-400/15 hover:bg-amber-400/15' : 'bg-gray-100 text-gray-700 border-gray-200 hover:bg-gray-200'}`}
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}>
            {theme === 'dark' ? <FiSun className="w-[18px] h-[18px] shrink-0" /> : <FiMoon className="w-[18px] h-[18px] shrink-0" />}
            {showLabel && <span className="text-[12.5px] font-semibold">{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>}
          </button>

          {user ? (
            <div className="space-y-1.5">
              {showLabel && (
                <div className="flex items-center gap-2.5 px-2 py-2 mb-1.5 rounded-xl bg-gray-50 dark:bg-white/[0.04] border border-gray-100 dark:border-white/[0.06]">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gradient-to-br from-indigo-500 to-blue-600 text-[11px] font-bold text-white">
                    {initials}
                  </span>
                  <div className="min-w-0">
                    <p className="font-semibold text-[12.5px] text-gray-900 dark:text-slate-100 truncate">{user.name}</p>
                    <p className="text-[10.5px] text-gray-500 dark:text-slate-400 truncate">{user.role === 'ADMIN' ? 'Company Administrator' : user.role.replace(/_/g, ' ')}</p>
                  </div>
                </div>
              )}
              <button onClick={() => { setShowChangePassword(true); setCpError(''); setCpSuccess(''); }} className={`flex items-center gap-3 px-3 py-2.5 w-full text-left text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-slate-100 hover:bg-gray-100 dark:hover:bg-white/[0.06] rounded-lg transition-colors ${showLabel ? '' : 'justify-center'}`}>
                <FiKey className="w-[17px] h-[17px] shrink-0" />{showLabel && <span className="text-[12.5px] font-medium">Change Password</span>}
              </button>
              <InstallApp showLabel={showLabel} className={`flex items-center gap-3 px-3 py-2.5 w-full text-left text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-slate-100 hover:bg-gray-100 dark:hover:bg-white/[0.06] rounded-lg transition-colors ${showLabel ? '' : 'justify-center'}`} />
              <button onClick={logout} className={`flex items-center gap-3 px-3 py-2.5 w-full text-left text-gray-600 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-300 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-lg transition-colors ${showLabel ? '' : 'justify-center'}`}>
                <FiLogOut className="w-[17px] h-[17px] shrink-0" />{showLabel && <span className="text-[12.5px] font-medium">Logout</span>}
              </button>
</div>
          ) : (
            <Link href="/login" className={`flex items-center gap-3 px-3 py-2.5 w-full text-left text-gray-700 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-white/[0.06] rounded-lg transition-colors ${showLabel ? '' : 'justify-center'}`}>
              <FiLogIn className="w-5 h-5 shrink-0" />{showLabel && <span className="text-sm">Login</span>}
            </Link>
          )}
        </div>
      </aside>

      {showChangePassword && (
        <div className="fixed inset-0 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => setShowChangePassword(false)}>
          <div className="bg-white dark:bg-gradient-to-b dark:from-[#142137] dark:to-[#0e192b] rounded-2xl shadow-2xl w-full max-w-md border border-gray-200 dark:border-white/10 p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-3 mb-5">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-300 border border-blue-500/15">
                  <FiKey className="w-5 h-5" />
                </span>
                <div>
                  <h2 className="text-lg font-bold text-gray-900 dark:text-slate-100 leading-tight">Change Password</h2>
                  <p className="text-xs text-gray-500 dark:text-slate-400">Use at least 10 characters.</p>
                </div>
              </div>
              <button aria-label="Close" onClick={() => setShowChangePassword(false)} className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-white/10 transition-colors"><FiX className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleChangePassword} className="space-y-3.5">
              <div><label className="block text-[12.5px] font-medium text-gray-700 dark:text-slate-300 mb-1.5">Current Password</label><PasswordInput value={cpCurrentPassword} onChange={e => setCpCurrentPassword(e.target.value)} required autoComplete="current-password" className={inputCls} /></div>
              <div><label className="block text-[12.5px] font-medium text-gray-700 dark:text-slate-300 mb-1.5">New Password</label><PasswordInput value={cpNewPassword} onChange={e => setCpNewPassword(e.target.value)} required minLength={8} autoComplete="new-password" className={inputCls} placeholder="Min. 10 characters" /></div>
              <div><label className="block text-[12.5px] font-medium text-gray-700 dark:text-slate-300 mb-1.5">Confirm New Password</label><PasswordInput value={cpConfirm} onChange={e => setCpConfirm(e.target.value)} required minLength={8} autoComplete="new-password" className={inputCls} /></div>
              {cpError && <p className="text-[12.5px] text-red-600 dark:text-red-300 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-400/20 rounded-lg px-3 py-2">{cpError}</p>}
              {cpSuccess && <p className="text-[12.5px] text-green-600 dark:text-green-300 bg-green-50 dark:bg-green-500/10 border border-green-200 dark:border-green-400/20 rounded-lg px-3 py-2">{cpSuccess}</p>}
              <div className="flex gap-2.5 pt-1.5">
                <button type="submit" disabled={cpLoading} className="flex-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold py-2.5 rounded-xl transition-colors">{cpLoading ? 'Updating...' : 'Update Password'}</button>
                <button type="button" onClick={() => setShowChangePassword(false)} className="flex-1 bg-gray-100 dark:bg-white/[0.06] hover:bg-gray-200 dark:hover:bg-white/[0.1] text-gray-700 dark:text-slate-300 font-semibold py-2.5 rounded-xl transition-colors border border-gray-200 dark:border-white/10">Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};

export default Sidebar;
