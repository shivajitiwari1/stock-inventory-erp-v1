import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Register Company - Stock Inventory ERP',
  description: 'Register your company for the Stock Inventory ERP platform.',
  alternates: { canonical: '/register' },
};

export default function RegisterLayout({ children }: { children: React.ReactNode }) {
  return children;
}
