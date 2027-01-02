import type { Metadata, Viewport } from "next";
import "./globals.css";

import { ThemeProvider } from '@/components/ThemeContext';
import ThemeInitScript from '@/components/ThemeInitScript';
import { AppShell } from '@/components/AppShell';
import TableSortEnhancer from '@/components/TableSortEnhancer';
import { RegisterServiceWorker } from '@/components/InstallApp';

export const metadata: Metadata = {
  title: "Stock Inventory ERP",
  description: "Inventory management dashboard and stock control system",
  appleWebApp: { capable: true, title: "Stock ERP", statusBarStyle: "default" },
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

export const viewport: Viewport = { themeColor: "#0b1220" };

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
      <body className="min-h-full">
        <ThemeInitScript />
        <RegisterServiceWorker />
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
