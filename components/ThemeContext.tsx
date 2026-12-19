'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';

type Theme = 'light' | 'dark';

/** Fresh storage key so inner ERP starts in the dark navy theme by default. */
export const THEME_STORAGE_KEY = 'erp-theme-v2';

/**
 * Public marketing/auth pages keep their own fixed appearance, so the `.dark`
 * class on <html> is only applied to inner ERP routes (inside the shell).
 */
const FIXED_PUBLIC_PATHS = [
  '/', '/features', '/industries', '/pricing', '/about', '/support', '/contact',
  '/register', '/demo', '/legal', '/forgot-password', '/reset-password',
  '/superadmin', '/login',
];
const isFixedPublicPath = (pathname: string) =>
  FIXED_PUBLIC_PATHS.some((p) => pathname === p || (p !== '/' && pathname.startsWith(p + '/')));

const ThemeContext = createContext<{
  theme: Theme;
  toggleTheme: () => void;
}>({ theme: 'dark', toggleTheme: () => {} });

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<Theme>('dark');
  const pathname = usePathname();

  // Load saved preference; when nothing is stored the inner shell defaults to dark.
  useEffect(() => {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') setTheme(stored);
  }, []);

  // Apply the dark class only on inner ERP pages so login/register/public pages stay unchanged.
  useEffect(() => {
    const isErp = !isFixedPublicPath(pathname);
    const dark = theme === 'dark' && isErp;
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  }, [theme, pathname]);

  const toggleTheme = () => {
    const next: Theme = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    localStorage.setItem(THEME_STORAGE_KEY, next);
  };

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export const useTheme = () => useContext(ThemeContext);
