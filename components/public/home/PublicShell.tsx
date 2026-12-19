import type { ReactNode } from 'react';
import HomeNav from './HomeNav';
import HomeFooter from './HomeFooter';
import ProductCredit from './ProductCredit';

const GRID_STYLE = {
  backgroundImage:
    'linear-gradient(to right, rgba(255,255,255,0.04) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.04) 1px, transparent 1px)',
  backgroundSize: '56px 56px',
  maskImage: 'radial-gradient(ellipse 80% 55% at 50% 0%, black, transparent 80%)',
  WebkitMaskImage: 'radial-gradient(ellipse 80% 55% at 50% 0%, black, transparent 80%)',
};

/**
 * Shared dark shell for all public pages linked from the header and footer.
 * Matches the homepage: navy canvas, ambient glows, 100% width content, dark nav/footer.
 */
export default function PublicShell({
  brandName,
  brandTagline,
  children,
}: {
  brandName: string;
  brandTagline: string;
  children: ReactNode;
}) {
  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-[#070B18] text-white selection:bg-blue-500/40">
      {/* Ambient background glows */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[560px] w-full overflow-hidden" aria-hidden="true">
        <div className="absolute inset-0" style={GRID_STYLE} />
        <div className="absolute -top-52 left-1/2 h-[460px] w-[900px] -translate-x-1/2 rounded-full bg-blue-600/20 blur-[150px]" />
        <div className="absolute right-[-4%] top-10 h-[360px] w-[360px] rounded-full bg-violet-600/20 blur-[130px]" />
        <div className="absolute left-[-6%] top-32 h-[300px] w-[300px] rounded-full bg-emerald-500/10 blur-[120px]" />
      </div>

      <div className="relative z-10 flex min-h-screen flex-col">
        <HomeNav brandName={brandName} />
        <main className="relative flex-1 w-full">{children}</main>
        <HomeFooter brandName={brandName} brandTagline={brandTagline} />
      </div>

      {/* Bottom-left product credit, matching the login / register pages */}
      <ProductCredit className="pointer-events-none fixed bottom-4 left-4 z-40 sm:left-6" />
    </div>
  );
}
