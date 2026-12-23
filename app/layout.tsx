import type { Metadata } from "next";
import "./globals.css";

import { ThemeProvider } from '@/components/ThemeContext';
import ThemeInitScript from '@/components/ThemeInitScript';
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
