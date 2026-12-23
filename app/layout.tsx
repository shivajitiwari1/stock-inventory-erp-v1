import type { Metadata } from "next";
import "./globals.css";

import { ThemeProvider } from '@/components/ThemeContext';
import { AppShell } from '@/components/AppShell';
import TableSortEnhancer from '@/components/TableSortEnhancer';

export const metadata: Metadata = {
  title: "Stock Inventory ERP",
  description: "Inventory management dashboard and stock control system",
  icons: {
    icon: [
      { url: '/brand-icon.svg?v=2', type: 'image/svg+xml' },
      { url: '/favicon.ico?v=2', sizes: 'any', type: 'image/x-icon' },
    ],
    apple: [
      { url: '/apple-icon.png?v=2', sizes: '180x180', type: 'image/png' },
    ],
  },
};

/**
 * Runs before first paint so inner ERP pages never flash a white background
 * while React hydrates and ThemeContext applies the `.dark` class.
 * Keep the storage key and fixed-public-path list in sync with ThemeContext.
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

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className="h-full antialiased"
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full">
        <ThemeProvider>
          
            <AppShell>
              {children}
            </AppShell>
            <TableSortEnhancer />
          
        </ThemeProvider>
      </body>
    </html>
  );
}
