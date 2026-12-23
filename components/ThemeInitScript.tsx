'use client';

import { useEffect, useLayoutEffect } from 'react';

/**
 * Runs before first paint so inner ERP pages never flash a white background
 * while React hydrates and ThemeContext applies the `.dark` class.
 * Keep the storage key and fixed-public-path list in sync with ThemeContext.
 *
 * The script element is created imperatively: rendering a <script> element
 * through React triggers React 19's "Encountered a script tag…" console
 * error in development.
 */
const themeScript = `(function(){try{
var p=location.pathname;
var fixed=['/','/features','/industries','/pricing','/about','/support','/contact','/register','/demo','/legal','/forgot-password','/reset-password','/super-admin','/login'];
var isFixed=fixed.some(function(x){return p===x||(x!=='/'&&p.indexOf(x+'/')===0)});
var saved=localStorage.getItem('erp-theme-v2');
var theme=saved==='light'||saved==='dark'?saved:'dark';
var dark=theme==='dark'&&!isFixed;
var root=document.documentElement;
root.classList.toggle('dark',dark);
root.style.colorScheme=dark?'dark':'light';
root.style.backgroundColor=dark?'#0b1322':'#ffffff';
}catch(e){}})();`;

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export default function ThemeInitScript() {
  useIsomorphicLayoutEffect(() => {
    const script = document.createElement('script');
    script.textContent = themeScript;
    document.head.appendChild(script);
    script.remove();
  }, []);
  return null;
}
