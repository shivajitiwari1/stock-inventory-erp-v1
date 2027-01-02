'use client';

import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';

export type UserRole = string;
export type UserAction = 'add' | 'edit' | 'delete' | 'archive' | 'approve' | 'reject' | 'post' | 'submit' | 'export' | 'import';

export interface PagePermission {
  view: boolean;
  add?: boolean;
  edit?: boolean;
  delete?: boolean;
  archive?: boolean;
  [action: string]: boolean | undefined;
}

export interface UserPermissions { [page: string]: PagePermission; }

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  status: 'ACTIVE' | 'INACTIVE';
  permissions?: UserPermissions;
  portal?: 'platform' | 'tenant';
  modules?:string[];
  company?: { id: string; code: string; name: string; status: string; plan: string } | null;
}

export interface LoginResult {
  ok: boolean;
  error?: string;
}

interface AuthContextType {
  user: User | null;
  login: (email: string, password: string, portal?: 'platform' | 'tenant',companyCode?:string) => Promise<LoginResult>;
  logout: () => Promise<void>;
  hasPermission: (requiredRole: UserRole) => boolean;
  canView: (page: string) => boolean;
  canDo: (page: string, action: UserAction) => boolean;
  isLoading: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(()=>{
    const controller=new AbortController()
    const original=window.fetch
    localStorage.removeItem('currentUser')
    if(location.pathname==='/login'){setIsLoading(false);return}
    // A rate limit, brief outage or cancelled request (Safari, on navigation) is not a sign-out: retry before treating the session as gone.
    const identify=async(attempt=0):Promise<Response>=>{
      const res=await original('/api/auth/me',{cache:'no-store',signal:controller.signal}).catch(e=>{if(controller.signal.aborted||attempt>=3)throw e;return null})
      if(res&&((res.status!==429&&res.status<500)||attempt>=3))return res
      const wait=Number(res?.headers.get('retry-after'))
      await new Promise(done=>setTimeout(done,Math.min(wait>0?wait*1000:1000*2**attempt,15000)))
      controller.signal.throwIfAborted()
      return identify(attempt+1)
    }
    identify().then(async res=>{
      if(!res.ok)throw Error()
      const {csrf,...identity}=await res.json()
      if(controller.signal.aborted)return
      window.fetch=(input,init)=>{
        const url=new URL(input instanceof Request?input.url:String(input),location.href)
        if(url.origin!==location.origin||!url.pathname.startsWith('/api/')||url.pathname.startsWith('/api/platform/'))return original(input,init)
        const headers=new Headers(init?.headers)
        headers.set('x-erp-csrf',csrf)
        return original(input,{...init,headers})
      }
      setUser(identity)
    }).catch(()=>{if(!controller.signal.aborted)setUser(null)}).finally(()=>{if(!controller.signal.aborted)setIsLoading(false)})
    return ()=>{controller.abort();window.fetch=original}
  },[])
  const login:AuthContextType['login']=async(email,password,portal='tenant',companyCode)=>{
    const response=await fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password,portal,companyCode})})
    const data=await response.json().catch(()=>({}))
    if(response.ok)return {ok:true}
    return {ok:false,error:typeof data.error==='string'&&data.error?data.error:'Check your email and password.'}
  }
  const logout=async()=>{
    await fetch('/api/auth/logout',{method:'POST'})
    sessionStorage.clear()
    window.location.replace('/login')
  }
  const hasPermission = (requiredRole: UserRole): boolean => {
    if (!user) return false;
    const hierarchy: Record<string, number> = { STAFF: 1, INVENTORY_MANAGER: 2, ADMIN: 3 };
    return (hierarchy[user.role] ?? 0) >= (hierarchy[requiredRole] ?? 0);
  };

  const canView = (page: string): boolean => {
    if (!user) return false;
    if (user.portal !== 'tenant') return false;
    if (user.role === 'ADMIN') return true;
    return user.permissions?.[page]?.view ?? false;
  };

  const canDo = (page: string, action: UserAction): boolean => {
    if (!user) return false;
    if (user.portal !== 'tenant') return false;
    if (user.role === 'ADMIN') return true;
    return user.permissions?.[page]?.[action] ?? false;
  };

  return (
    <AuthContext.Provider value={{ user, login, logout, hasPermission, canView, canDo, isLoading }}>
      {children}
    </AuthContext.Provider>
  );
};
